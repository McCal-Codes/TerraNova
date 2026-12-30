use serde::{Deserialize, Serialize};

/// Settings asset loaded from HytaleGenerator/Settings/.
#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(default, rename_all = "PascalCase")]
pub struct SettingsAsset {
    /// The game reads `ConcurrencyOverride`; 0 lets it pick the thread count.
    /// `CustomConcurrency` is the name older TerraNova files used.
    #[serde(alias = "CustomConcurrency")]
    pub concurrency_override: i32,
    pub buffer_capacity_factor: f64,
    pub target_view_distance: f64,
    pub target_player_count: f64,
    pub stats_checkpoints: Vec<i32>,
}

impl SettingsAsset {
    pub fn new() -> Self {
        Self {
            concurrency_override: 0,
            buffer_capacity_factor: 0.3,
            target_view_distance: 512.0,
            target_player_count: 3.0,
            stats_checkpoints: Vec::new(),
        }
    }
}
