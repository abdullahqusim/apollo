//! Clinical targets. `students.passes` maps each name to the number of graded
//! passes (not treatments carried out). Names match the `clinical_target` enum.

use serde::Serialize;

#[derive(Serialize)]
pub struct Target {
    /// Value of the `clinical_target` enum.
    pub name: &'static str,
    pub label: &'static str,
    /// Minimum number of passes a student needs. Going over is fine.
    pub minimum: i32,
    /// Whether a phone call can be triaged towards it. Consent and injections
    /// happen inside other appointments, so the model never picks them.
    pub triageable: bool,
}

const fn target(name: &'static str, label: &'static str, minimum: i32, triageable: bool) -> Target {
    Target { name, label, minimum, triageable }
}

pub const TARGETS: [Target; 8] = [
    target("examinations", "Examinations", 3, true),
    target("cleanings", "Cleanings", 2, true),
    target("gaining_consent", "Gaining consent", 2, false),
    target("fillings", "Fillings", 25, true),
    target("root_canals", "Root canals", 3, true),
    target("dentures", "Dentures", 4, true),
    target("extractions", "Extractions", 15, true),
    target("injections", "Injections", 10, false),
];

pub fn is_known(name: &str) -> bool {
    TARGETS.iter().any(|target| target.name == name)
}
