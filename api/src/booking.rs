//! Self-booking: a newly registered patient picks their first appointment.
//!
//! Once the registration form is completed and a student assigned, the web app
//! takes the patient straight on to its `/book/<token>` page (the same token as
//! their registration link). That page's server talks to these two routes.
//! Booking texts the patient the details of their appointment and a link to
//! `/reschedule/<token>`, where they can move it to another free slot.
//!
//! Slots are two hours long, start on the hour inside clinic hours, fall on the
//! weekdays the patient said they can attend, and are free in the student's diary.

use axum::{
    Json,
    extract::{Path, State},
    http::StatusCode,
};
use chrono::{DateTime, Datelike, Duration, NaiveDate, TimeZone, Timelike, Utc, Weekday};
use chrono_tz::Europe::London;
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::{
    AppState,
    appointments::{CLOSES, OPENS},
    events::AppEvent,
    sms,
};

type ApiError = (StatusCode, String);

/// Every self-booked appointment is this long.
const SLOT_HOURS: i64 = 2;
/// How many days ahead slots are offered for, starting tomorrow.
const DAYS_AHEAD: i64 = 14;

#[derive(Serialize)]
pub struct Booking {
    student_name: String,
    clinic_bay: i32,
    /// The appointment, once one is booked. `days` is then empty.
    appointment: Option<Slot>,
    /// Days with at least one free slot, soonest first.
    days: Vec<Day>,
}

#[derive(Serialize, sqlx::FromRow, Debug, PartialEq, Clone, Copy)]
pub struct Slot {
    starts_at: DateTime<Utc>,
    ends_at: DateTime<Utc>,
}

#[derive(Serialize, Debug, PartialEq)]
pub struct Day {
    /// The date in UK time.
    date: NaiveDate,
    slots: Vec<Slot>,
}

#[derive(Deserialize)]
pub struct Choice {
    starts_at: DateTime<Utc>,
}

/// What a patient is told when the time they picked has just gone.
fn taken() -> ApiError {
    (StatusCode::CONFLICT, "That time is no longer available. Please choose another.".to_string())
}

/// Where a patient moves their appointment: a page of the web app.
fn reschedule_link(state: &AppState, token: &str) -> String {
    format!("{}/reschedule/{token}", state.config.public_web_url)
}

fn internal(error: sqlx::Error) -> ApiError {
    (StatusCode::INTERNAL_SERVER_ERROR, error.to_string())
}

fn weekday_code(day: Weekday) -> Option<&'static str> {
    match day {
        Weekday::Mon => Some("mon"),
        Weekday::Tue => Some("tue"),
        Weekday::Wed => Some("wed"),
        Weekday::Thu => Some("thu"),
        Weekday::Fri => Some("fri"),
        Weekday::Sat | Weekday::Sun => None,
    }
}

/// The slots a patient can be offered: on the weekdays in `availability`, from
/// the day after `today` (UK date), clear of every interval in `busy`.
pub fn free_slots(today: NaiveDate, availability: &[String], busy: &[Slot]) -> Vec<Day> {
    let mut days = Vec::new();
    for ahead in 1..=DAYS_AHEAD {
        let date = today + Duration::days(ahead);
        let attends = weekday_code(date.weekday())
            .is_some_and(|code| availability.iter().any(|day| day == code));
        if !attends {
            continue;
        }
        let slots: Vec<Slot> = (OPENS.hour()..CLOSES.hour())
            .filter_map(|hour| {
                // `single` skips the hour that does not exist or happens twice
                // when the clocks change (never inside clinic hours anyway).
                let start = London.from_local_datetime(&date.and_hms_opt(hour, 0, 0)?).single()?;
                let end = start + Duration::hours(SLOT_HOURS);
                let inside = end.date_naive() == date && end.time() <= CLOSES;
                inside.then(|| Slot {
                    starts_at: start.with_timezone(&Utc),
                    ends_at: end.with_timezone(&Utc),
                })
            })
            .filter(|slot| {
                busy.iter().all(|taken| slot.ends_at <= taken.starts_at || slot.starts_at >= taken.ends_at)
            })
            .collect();
        if !slots.is_empty() {
            days.push(Day { date, slots });
        }
    }
    days
}

/// Who a booking link is for.
struct Link {
    call_id: Uuid,
    patient_id: Uuid,
    student_id: i32,
    student_name: String,
    clinic_bay: i32,
    availability: Vec<String>,
    /// The number on the patient's record, for the confirmation text.
    phone: String,
}

async fn find_link(state: &AppState, token: &str) -> Result<Link, ApiError> {
    #[allow(clippy::type_complexity)]
    let row: Option<(
        Uuid,
        Option<Uuid>,
        Option<i32>,
        Option<String>,
        Option<i32>,
        Option<Vec<String>>,
        Option<String>,
    )> =
        sqlx::query_as(
            "SELECT c.id, p.id, s.id, s.name, s.clinic_bay, p.availability, p.phone
             FROM calls c
             LEFT JOIN patients p ON p.id = c.patient_id
             LEFT JOIN students s ON s.id = p.student_id
             WHERE c.registration_token = $1",
        )
        .bind(token)
        .fetch_optional(&state.db)
        .await
        .map_err(internal)?;
    let Some((call_id, patient_id, student_id, student_name, clinic_bay, availability, phone)) = row
    else {
        return Err((StatusCode::NOT_FOUND, "This link is not valid.".into()));
    };
    match (patient_id, student_id, student_name, clinic_bay, availability, phone) {
        (
            Some(patient_id),
            Some(student_id),
            Some(student_name),
            Some(clinic_bay),
            Some(availability),
            Some(phone),
        ) => Ok(Link {
            call_id,
            patient_id,
            student_id,
            student_name,
            clinic_bay,
            availability,
            phone,
        }),
        // Not registered yet: the page sends them to the registration form.
        (None, ..) => Err((StatusCode::CONFLICT, "not_registered".into())),
        // Registered, but with no student to book with.
        _ => Err((StatusCode::CONFLICT, "no_student".into())),
    }
}

/// One of the patient's appointments.
#[derive(sqlx::FromRow)]
struct Booked {
    id: Uuid,
    starts_at: DateTime<Utc>,
    ends_at: DateTime<Utc>,
    status: String,
}

impl Booked {
    fn slot(&self) -> Slot {
        Slot { starts_at: self.starts_at, ends_at: self.ends_at }
    }
}

/// The patient's appointment that is still to come, if they have one.
async fn upcoming(state: &AppState, patient_id: Uuid) -> Result<Option<Booked>, ApiError> {
    sqlx::query_as(
        "SELECT id, starts_at, ends_at, status FROM appointments
         WHERE patient_id = $1 AND status IN ('scheduled', 'in_progress') AND ends_at > now()
         ORDER BY starts_at LIMIT 1",
    )
    .bind(patient_id)
    .fetch_optional(&state.db)
    .await
    .map_err(internal)
}

/// The slots the patient can be offered. `moving` is the appointment being
/// rescheduled, if any: its own time does not count as taken.
async fn offered(state: &AppState, link: &Link, moving: Option<Uuid>) -> Result<Vec<Day>, ApiError> {
    // Everything in the student's diary from now on that is not cancelled.
    let busy: Vec<Slot> = sqlx::query_as(
        "SELECT starts_at, ends_at FROM appointments
         WHERE student_id = $1 AND status <> 'cancelled' AND ends_at > now()
           AND ($2::uuid IS NULL OR id <> $2)",
    )
    .bind(link.student_id)
    .bind(moving)
    .fetch_all(&state.db)
    .await
    .map_err(internal)?;
    let today = Utc::now().with_timezone(&London).date_naive();
    Ok(free_slots(today, &link.availability, &busy))
}

/// `GET /book/{token}`
pub async fn get(
    State(state): State<AppState>,
    Path(token): Path<String>,
) -> Result<Json<Booking>, ApiError> {
    let link = find_link(&state, &token).await?;
    let appointment = upcoming(&state, link.patient_id).await?.map(|booked| booked.slot());
    let days =
        if appointment.is_some() { Vec::new() } else { offered(&state, &link, None).await? };
    Ok(Json(Booking {
        student_name: link.student_name,
        clinic_bay: link.clinic_bay,
        appointment,
        days,
    }))
}

/// `POST /book/{token}`: books one of the offered slots.
pub async fn book(
    State(state): State<AppState>,
    Path(token): Path<String>,
    Json(choice): Json<Choice>,
) -> Result<(StatusCode, Json<Slot>), ApiError> {
    let link = find_link(&state, &token).await?;
    if upcoming(&state, link.patient_id).await?.is_some() {
        return Err((StatusCode::CONFLICT, "You already have an appointment booked.".into()));
    }

    // Only a slot that would be offered right now can be booked, which covers
    // clinic hours, the patient's days and the student's diary in one check.
    let slot = offered(&state, &link, None)
        .await?
        .into_iter()
        .flat_map(|day| day.slots)
        .find(|slot| slot.starts_at == choice.starts_at)
        .ok_or_else(taken)?;

    sqlx::query(
        "INSERT INTO appointments (patient_id, student_id, starts_at, ends_at)
         VALUES ($1, $2, $3, $4)",
    )
    .bind(link.patient_id)
    .bind(link.student_id)
    .bind(slot.starts_at)
    .bind(slot.ends_at)
    .execute(&state.db)
    .await
    .map_err(|error| match error.as_database_error().and_then(|db| db.code()) {
        // exclusion_violation: someone else took the time a moment ago.
        Some(code) if code == "23P01" => taken(),
        _ => internal(error),
    })?;

    tracing::info!(call_id = %link.call_id, student_id = link.student_id, "patient booked their first appointment");
    let _ = state.events.send(AppEvent::Call {
        call_id: link.call_id,
        kind: "appointment_booked".into(),
        detail: format!("with student {}", link.student_id),
    });
    // Their record of the appointment. In the background, so a slow text
    // cannot hold up the page.
    tokio::spawn(sms::text_patient(
        state.clone(),
        link.call_id,
        link.patient_id,
        link.phone,
        sms::booked_body(
            slot.starts_at,
            slot.ends_at,
            &link.student_name,
            &reschedule_link(&state, &token),
        ),
        "appointment confirmation",
    ));
    Ok((StatusCode::CREATED, Json(slot)))
}

/// The appointment a patient may move through their link: booked, and not yet
/// started. The errors are codes the web page turns into the right screen.
async fn movable(state: &AppState, link: &Link) -> Result<Booked, ApiError> {
    let Some(current) = upcoming(state, link.patient_id).await? else {
        // Nothing booked: the page sends them to book instead.
        return Err((StatusCode::CONFLICT, "not_booked".into()));
    };
    if current.status != "scheduled" || current.starts_at <= Utc::now() {
        return Err((StatusCode::CONFLICT, "too_late".into()));
    }
    Ok(current)
}

/// `GET /reschedule/{token}`: the current appointment and the times it could move to.
pub async fn get_move(
    State(state): State<AppState>,
    Path(token): Path<String>,
) -> Result<Json<Booking>, ApiError> {
    let link = find_link(&state, &token).await?;
    let current = movable(&state, &link).await?;
    // Its own time is free to the patient, but there is no point offering it.
    let mut days = offered(&state, &link, Some(current.id)).await?;
    for day in &mut days {
        day.slots.retain(|slot| *slot != current.slot());
    }
    days.retain(|day| !day.slots.is_empty());
    Ok(Json(Booking {
        student_name: link.student_name,
        clinic_bay: link.clinic_bay,
        appointment: Some(current.slot()),
        days,
    }))
}

/// `POST /reschedule/{token}`: moves the appointment to one of the offered slots.
pub async fn move_to(
    State(state): State<AppState>,
    Path(token): Path<String>,
    Json(choice): Json<Choice>,
) -> Result<Json<Slot>, ApiError> {
    let link = find_link(&state, &token).await?;
    let current = movable(&state, &link).await?;
    let slot = offered(&state, &link, Some(current.id))
        .await?
        .into_iter()
        .flat_map(|day| day.slots)
        .find(|slot| slot.starts_at == choice.starts_at && *slot != current.slot())
        .ok_or_else(taken)?;

    let moved = sqlx::query(
        "UPDATE appointments SET starts_at = $2, ends_at = $3
         WHERE id = $1 AND status = 'scheduled'",
    )
    .bind(current.id)
    .bind(slot.starts_at)
    .bind(slot.ends_at)
    .execute(&state.db)
    .await
    .map_err(|error| match error.as_database_error().and_then(|db| db.code()) {
        // exclusion_violation: someone else took the time a moment ago.
        Some(code) if code == "23P01" => taken(),
        _ => internal(error),
    })?;
    if moved.rows_affected() == 0 {
        return Err((StatusCode::CONFLICT, "too_late".into()));
    }

    tracing::info!(call_id = %link.call_id, student_id = link.student_id, "patient moved their appointment");
    let _ = state.events.send(AppEvent::Call {
        call_id: link.call_id,
        kind: "appointment_moved".into(),
        detail: format!("with student {}", link.student_id),
    });
    tokio::spawn(sms::text_patient(
        state.clone(),
        link.call_id,
        link.patient_id,
        link.phone,
        sms::moved_body(
            slot.starts_at,
            slot.ends_at,
            &link.student_name,
            &reschedule_link(&state, &token),
        ),
        "appointment moved",
    ));
    Ok(Json(slot))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn date(day: u32) -> NaiveDate {
        // December 2026: the 1st is a Tuesday.
        NaiveDate::from_ymd_opt(2026, 12, day).unwrap()
    }

    fn utc(day: u32, hour: u32, minute: u32) -> DateTime<Utc> {
        // UK time is UTC in December.
        Utc.with_ymd_and_hms(2026, 12, day, hour, minute, 0).unwrap()
    }

    fn days(codes: &[&str]) -> Vec<String> {
        codes.iter().map(|code| code.to_string()).collect()
    }

    #[test]
    fn offers_two_hour_slots_on_the_hour_within_clinic_hours() {
        let offered = free_slots(date(1), &days(&["wed"]), &[]);
        // Two Wednesdays fall in the next fourteen days.
        assert_eq!(offered.iter().map(|day| day.date).collect::<Vec<_>>(), [date(2), date(9)]);
        let starts: Vec<u32> = offered[0].slots.iter().map(|slot| slot.starts_at.hour()).collect();
        assert_eq!(starts, [9, 10, 11, 12, 13, 14, 15]);
        assert!(offered[0].slots.iter().all(|slot| slot.ends_at - slot.starts_at == Duration::hours(2)));
    }

    #[test]
    fn only_offers_the_days_the_patient_can_attend_and_never_today_or_weekends() {
        // Today is Tuesday the 1st.
        let offered = free_slots(date(1), &days(&["tue", "fri"]), &[]);
        let dates: Vec<NaiveDate> = offered.iter().map(|day| day.date).collect();
        assert_eq!(dates, [date(4), date(8), date(11), date(15)]);
    }

    #[test]
    fn leaves_out_slots_that_overlap_the_students_diary() {
        // Busy 10:00 to 11:15 on Wednesday the 2nd.
        let busy = [Slot { starts_at: utc(2, 10, 0), ends_at: utc(2, 11, 15) }];
        let offered = free_slots(date(1), &days(&["wed"]), &busy);
        let starts: Vec<u32> = offered[0].slots.iter().map(|slot| slot.starts_at.hour()).collect();
        // 09:00, 10:00 and 11:00 would all run into it; 12:00 onwards is clear.
        assert_eq!(starts, [12, 13, 14, 15]);
        // The following Wednesday is untouched.
        assert_eq!(offered[1].slots.len(), 7);
    }

    #[test]
    fn a_fully_booked_day_is_left_out() {
        let busy = [Slot { starts_at: utc(2, 9, 0), ends_at: utc(2, 17, 0) }];
        let offered = free_slots(date(1), &days(&["wed"]), &busy);
        assert_eq!(offered.iter().map(|day| day.date).collect::<Vec<_>>(), [date(9)]);
    }

    #[test]
    fn slots_are_in_uk_time_during_summer() {
        // Monday 29 June 2026, UK time is UTC+1.
        let today = NaiveDate::from_ymd_opt(2026, 6, 28).unwrap();
        let offered = free_slots(today, &days(&["mon"]), &[]);
        assert_eq!(offered[0].slots[0].starts_at, Utc.with_ymd_and_hms(2026, 6, 29, 8, 0, 0).unwrap());
    }
}
