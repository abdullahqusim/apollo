//! Chooses the student a newly registered patient is assigned to.
//!
//! Plain rules, no model. The first group below that has anyone in it is used:
//!
//! 1. Students who focus on the call's category and still need it.
//! 2. Any other student who still needs it.
//! 3. Everyone (nobody needs it, or the category is "other").
//!
//! "Still needs it" counts the patients a student has already been given for
//! that category as if they were passes, so the patients are shared out before
//! any pass is graded.
//!
//! Within the group, the patient goes to the student with the most still to go
//! (groups 1 and 2), then the fewest patients, then the most targets met, then
//! at random.

use std::collections::HashMap;

use sqlx::types::Json as Jsonb;
use uuid::Uuid;

use crate::targets::TARGETS;

/// Loads every student as a [`Candidate`]. `$1` is the call's category.
pub const CANDIDATES_SQL: &str = "
    SELECT s.id, s.passes, s.focus::text[] AS focus,
           (SELECT count(*) FROM patients p WHERE p.student_id = s.id) AS patients,
           (SELECT count(*) FROM patients p
             WHERE p.student_id = s.id
               AND EXISTS (SELECT 1 FROM calls c
                            WHERE c.patient_id = p.id AND c.category = $1)
               AND NOT EXISTS (SELECT 1 FROM appointments a
                                WHERE a.patient_id = p.id AND a.status = 'completed')
           ) AS pending
    FROM students s";

/// What the rules need to know about a student.
#[derive(sqlx::FromRow)]
pub struct Candidate {
    pub id: i32,
    /// Graded passes per target. A missing target means 0.
    pub passes: Jsonb<HashMap<String, i32>>,
    pub focus: Vec<String>,
    /// How many patients are assigned to them.
    pub patients: i64,
    /// How many of those came in for this call's category and have not yet had
    /// a completed appointment: passes they are on the way to.
    pub pending: i64,
}

impl Candidate {
    fn passes_in(&self, target: &str) -> i32 {
        self.passes.get(target).copied().unwrap_or(0)
    }

    /// How many of the clinical targets this student has reached the minimum for.
    fn targets_met(&self) -> usize {
        TARGETS.iter().filter(|target| self.passes_in(target.name) >= target.minimum).count()
    }

    fn focuses_on(&self, target: &str) -> bool {
        self.focus.iter().any(|focus| focus == target)
    }
}

/// Why a student was chosen.
#[derive(Debug, PartialEq)]
pub enum Basis {
    /// They focus on the call's category and have this many still to go.
    Focus { target: &'static str, to_go: i64 },
    /// Nobody who focuses on the category still needs it; they do, by this many.
    Needs { target: &'static str, to_go: i64 },
    /// Nobody needs the category; they have the fewest patients.
    Freest { patients: i64 },
}

impl std::fmt::Display for Basis {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Basis::Focus { target, to_go } => write!(f, "focuses on {target}, {to_go} still to go"),
            Basis::Needs { target, to_go } => {
                write!(f, "needs {target} ({to_go} still to go), though it is not a focus")
            }
            Basis::Freest { patients } => {
                write!(f, "no one needs this; fewest patients ({patients})")
            }
        }
    }
}

/// The students who are equally the best choice, and why. Empty when there are
/// no students at all.
pub fn shortlist(category: Option<&str>, students: &[Candidate]) -> (Vec<i32>, Option<Basis>) {
    // The best of a group: most still to go, then fewest patients, then most
    // targets met. Everyone level on all three is returned.
    fn best(group: &[(&Candidate, i64)]) -> (Vec<i32>, i64, i64) {
        let key = |(student, to_go): &(&Candidate, i64)| {
            (*to_go, -student.patients, student.targets_met())
        };
        let top = group.iter().map(key).max().expect("the group is not empty");
        let ids = group.iter().filter(|entry| key(entry) == top).map(|(s, _)| s.id).collect();
        (ids, top.0, -top.1)
    }

    // How far each student still is from the category's minimum, counting the
    // patients they already have for it.
    let target = category.and_then(|name| TARGETS.iter().find(|target| target.name == name));
    if let Some(target) = target {
        let needing: Vec<(&Candidate, i64)> = students
            .iter()
            .map(|s| (s, i64::from(target.minimum - s.passes_in(target.name)) - s.pending))
            .filter(|(_, to_go)| *to_go > 0)
            .collect();

        let focused: Vec<_> =
            needing.iter().copied().filter(|(s, _)| s.focuses_on(target.name)).collect();
        if !focused.is_empty() {
            let (ids, to_go, _) = best(&focused);
            return (ids, Some(Basis::Focus { target: target.name, to_go }));
        }
        if !needing.is_empty() {
            let (ids, to_go, _) = best(&needing);
            return (ids, Some(Basis::Needs { target: target.name, to_go }));
        }
    }

    // Nobody needs it: the student with the fewest patients.
    if students.is_empty() {
        return (Vec::new(), None);
    }
    let everyone: Vec<(&Candidate, i64)> = students.iter().map(|s| (s, 0)).collect();
    let (ids, _, patients) = best(&everyone);
    (ids, Some(Basis::Freest { patients }))
}

/// The student to assign, picking at random among equals. `None` when there
/// are no students.
pub fn choose(category: Option<&str>, students: &[Candidate]) -> Option<(i32, Basis)> {
    let (ids, basis) = shortlist(category, students);
    if ids.is_empty() {
        return None;
    }
    // A fresh UUID is random enough for a fair pick.
    let pick = (Uuid::new_v4().as_u128() % ids.len() as u128) as usize;
    Some((ids[pick], basis?))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn student(id: i32, focus: &[&str], passes: &[(&str, i32)]) -> Candidate {
        Candidate {
            id,
            focus: focus.iter().map(|name| name.to_string()).collect(),
            passes: Jsonb(passes.iter().map(|(name, count)| (name.to_string(), *count)).collect()),
            patients: 0,
            pending: 0,
        }
    }

    /// The same student with `patients` assigned, `pending` of them for the category.
    fn with(mut student: Candidate, patients: i64, pending: i64) -> Candidate {
        student.patients = patients;
        student.pending = pending;
        student
    }

    // Minimums used below: fillings 25, extractions 15, dentures 4, cleanings 2.

    #[test]
    fn a_focused_student_who_needs_it_comes_first_even_with_less_to_go() {
        let students = [
            student(1, &["cleanings"], &[("cleanings", 1)]), // 1 to go, focused
            student(2, &[], &[]),                            // 2 to go, not focused
        ];
        let (ids, basis) = shortlist(Some("cleanings"), &students);
        assert_eq!(ids, [1]);
        assert_eq!(basis, Some(Basis::Focus { target: "cleanings", to_go: 1 }));
    }

    #[test]
    fn among_focused_students_the_one_with_most_to_go_wins() {
        let students = [
            student(1, &["fillings"], &[("fillings", 20)]),
            student(2, &["fillings"], &[("fillings", 3)]),
        ];
        let (ids, basis) = shortlist(Some("fillings"), &students);
        assert_eq!(ids, [2]);
        assert_eq!(basis, Some(Basis::Focus { target: "fillings", to_go: 22 }));
    }

    #[test]
    fn a_focused_student_who_has_met_it_loses_to_anyone_who_still_needs_it() {
        let students = [
            student(1, &["extractions"], &[("extractions", 15)]), // focused, met
            student(2, &[], &[("extractions", 14)]),              // 1 to go
            student(3, &[], &[("extractions", 9)]),               // 6 to go
        ];
        let (ids, basis) = shortlist(Some("extractions"), &students);
        assert_eq!(ids, [3]);
        assert_eq!(basis, Some(Basis::Needs { target: "extractions", to_go: 6 }));
    }

    #[test]
    fn patients_already_given_count_as_passes() {
        // Both need 4 dentures. Student 1 already has two denture patients.
        let students = [
            with(student(1, &["dentures"], &[]), 2, 2),
            student(2, &["dentures"], &[("dentures", 1)]),
        ];
        let (ids, basis) = shortlist(Some("dentures"), &students);
        assert_eq!(ids, [2]);
        assert_eq!(basis, Some(Basis::Focus { target: "dentures", to_go: 3 }));

        // With enough patients on the way, a focused student no longer needs it.
        let students = [
            with(student(1, &["cleanings"], &[("cleanings", 1)]), 1, 1),
            student(2, &[], &[]),
        ];
        let (ids, basis) = shortlist(Some("cleanings"), &students);
        assert_eq!(ids, [2]);
        assert_eq!(basis, Some(Basis::Needs { target: "cleanings", to_go: 2 }));
    }

    #[test]
    fn ties_go_to_the_fewest_patients_then_the_most_targets_met() {
        let students = [
            with(student(1, &[], &[]), 1, 0),
            student(2, &[], &[]),
            student(3, &[], &[("examinations", 3)]), // one target met
        ];
        // All three have 25 fillings to go; 2 and 3 have no patients; 3 has met more.
        assert_eq!(shortlist(Some("fillings"), &students).0, [3]);
    }

    #[test]
    fn when_nobody_needs_it_the_freest_student_gets_it() {
        let students = [
            with(student(1, &["cleanings"], &[("cleanings", 2)]), 3, 0),
            with(student(2, &[], &[("cleanings", 5)]), 1, 0),
            with(student(3, &[], &[("cleanings", 2)]), 2, 0),
        ];
        for category in [Some("cleanings"), Some("other"), None] {
            let (ids, basis) = shortlist(category, &students);
            assert_eq!(ids, [2], "{category:?}");
            assert_eq!(basis, Some(Basis::Freest { patients: 1 }));
        }
    }

    #[test]
    fn students_level_on_everything_are_picked_between_at_random() {
        let students = [student(1, &[], &[]), student(2, &[], &[]), with(student(3, &[], &[]), 1, 0)];
        assert_eq!(shortlist(Some("fillings"), &students).0, [1, 2]);
        for _ in 0..20 {
            assert!([1, 2].contains(&choose(Some("fillings"), &students).unwrap().0));
        }
    }

    #[test]
    fn no_students_means_no_assignment() {
        assert_eq!(shortlist(Some("fillings"), &[]), (vec![], None));
        assert!(choose(Some("fillings"), &[]).is_none());
    }
}
