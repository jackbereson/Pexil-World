//! Deterministic, read-only spatial catalog for the campaign map. Existing
//! campaign destinations retain their identities and gameplay authority.
use serde::Serialize;
use serde_json::{json, Value};

pub const SECTOR_COUNT: u16 = 64;
const SYSTEM_COUNT: u16 = 32;

#[derive(Serialize)]
struct Sector {
    id: u16,
    name: String,
    position: [f32; 3],
    known: u8,
}

#[derive(Serialize)]
struct System {
    id: String,
    name: String,
    position: [f32; 3],
    bodies: Vec<String>,
    objects: Vec<&'static str>,
}

// The same fixed catalog drives the browser picker and the saved map identity.
// Objects never enter the mission destination list or the cube-sphere tile ABI.
#[derive(serde::Deserialize)]
struct Celestial {
    id: String,
    system: String,
    sector: u16,
}

fn celestial() -> &'static [Celestial] {
    static RECORDS: std::sync::OnceLock<Vec<Celestial>> = std::sync::OnceLock::new();
    RECORDS.get_or_init(|| {
        serde_json::from_str(include_str!("../../../src/universal-map/celestial.json"))
            .expect("invalid celestial catalog")
    })
}

fn hash(seed: u32, x: i32, y: i32, z: i32) -> u32 {
    let mut n = seed
        ^ (x as u32).wrapping_mul(374_761_393)
        ^ (y as u32).wrapping_mul(668_265_263)
        ^ (z as u32).wrapping_mul(1_274_126_177);
    n = (n ^ (n >> 13)).wrapping_mul(1_274_126_177);
    n ^ (n >> 16)
}

fn random(seed: u32, x: i32, y: i32, z: i32) -> f32 {
    hash(seed, x, y, z) as f32 / u32::MAX as f32
}

pub(crate) fn sector_position(seed: u32, id: u16) -> [f32; 3] {
    let i = i32::from(id);
    let arm = (id % 4) as f32 * std::f32::consts::FRAC_PI_2;
    let radius = 0.13 + (f32::from(id / 4) / 15.) * 0.79;
    let angle = arm + radius * 5.1 + (random(seed, i, 1, 0) - 0.5) * 0.16;
    [
        radius * angle.cos(),
        (random(seed, i, 2, 0) - 0.5) * 0.08,
        radius * angle.sin(),
    ]
}

// The seven authored systems retain their exact body IDs and seed offsets.
// Other systems get compact, reproducible addresses. Never trust a kind from a save.
fn authored(sector: u16, slot: u16) -> bool {
    matches!((sector, slot), (0, 0 | 1 | 30 | 31) | (1, 0 | 30 | 31))
}

fn planet_count(seed: u32, sector: u16, slot: u16) -> u32 {
    3 + hash(seed, sector.into(), slot.into(), 81) % 4
}

fn planet_kind(seed: u32, sector: u16, slot: u16, index: u32) -> u32 {
    // A non-zero stride modulo the 43 V2 materials avoids repeated siblings.
    let start = hash(seed, sector.into(), slot.into(), 82) % 43;
    let stride = 1 + hash(seed, sector.into(), slot.into(), 83) % 42;
    5 + (start + index * stride) % 43
}

fn planet_id(sector: u16, slot: u16, index: u32, kind: u32) -> String {
    format!("s{sector}-{slot}:{index}:{kind}")
}

fn terrain_identity(seed: u32, body: &str) -> Result<(u32, u32), String> {
    if !body.contains(':') {
        let kind = body_kind(body)?;
        return Ok((kind, seed.wrapping_add(kind * 581)));
    }
    let invalid = || "Invalid procedural planet".to_owned();
    if body.len() > 14 {
        return Err(invalid());
    }
    let mut parts = body
        .strip_prefix('s')
        .ok_or_else(invalid)?
        .split(['-', ':']);
    let sector = parts
        .next()
        .and_then(|v| v.parse::<u16>().ok())
        .ok_or_else(invalid)?;
    let slot = parts
        .next()
        .and_then(|v| v.parse::<u16>().ok())
        .ok_or_else(invalid)?;
    let index = parts
        .next()
        .and_then(|v| v.parse::<u32>().ok())
        .ok_or_else(invalid)?;
    if sector >= SECTOR_COUNT
        || slot >= SYSTEM_COUNT
        || authored(sector, slot)
        || index >= planet_count(seed, sector, slot)
    {
        return Err(invalid());
    }
    let kind = planet_kind(seed, sector, slot, index);
    if body != planet_id(sector, slot, index, kind) {
        return Err(invalid());
    }
    Ok((
        kind,
        hash(seed, sector.into(), slot.into(), 100 + index as i32),
    ))
}

pub fn atlas(seed: u32, sector: u16) -> Result<Value, String> {
    if sector >= SECTOR_COUNT {
        return Err("Unknown sector".into());
    }
    let sectors: Vec<_> = (0..SECTOR_COUNT)
        .map(|id| Sector {
            id,
            name: match id {
                0 => "Sol Sector".into(),
                1 => "Kharuun Frontier".into(),
                _ => format!("Sector {:02}", id + 1),
            },
            position: sector_position(seed, id),
            known: match id {
                0 => 4,
                1 => 3,
                2..=4 => 3,
                _ => 0,
            },
        })
        .collect();
    let systems: Vec<_> = (0..SYSTEM_COUNT)
        .map(|id| {
            let (name, key, bodies): (&str, String, &[&str]) = match (sector, id) {
                (0, 0) => (
                    "Sol",
                    "sol".into(),
                    &[
                        "terra",
                        "earth_orbit",
                        "moon",
                        "mars",
                        "mercury",
                        "venus",
                        "jupiter",
                        "saturn",
                        "uranus",
                        "neptune",
                    ],
                ),
                (0, 1) => (
                    "Nymari",
                    "nymari".into(),
                    &[
                        "tide_garden",
                        "monsoon",
                        "pelagos",
                        "spire",
                        "rime",
                        "viridia",
                        "glacia",
                        "haze",
                    ],
                ),
                (1, 0) => (
                    "Kharuun",
                    "kharuun".into(),
                    &[
                        "stone_ring",
                        "saffron",
                        "cinder",
                        "vitriol",
                        "twilight",
                        "anvil",
                        "drifter",
                    ],
                ),
                (0, 30) => (
                    "Aurelia",
                    "aurelia".into(),
                    &["prism", "halite", "onyx", "bismuth", "aurum", "opal"],
                ),
                (0, 31) => (
                    "Thalassa",
                    "thalassa".into(),
                    &["lumen", "lotus", "kelp", "mycelia", "amber", "lagoon"],
                ),
                (1, 30) => (
                    "Vayun",
                    "vayun".into(),
                    &["tempest", "cirrus", "eclipse", "zephyr", "wisp", "ion"],
                ),
                (1, 31) => (
                    "Umbra",
                    "umbra".into(),
                    &["basalt", "brine", "scar", "fumarole", "noctis", "dust"],
                ),
                _ => ("Uncharted system", format!("s{sector}-{id}"), &[]),
            };
            let i = i32::from(id);
            let s = i32::from(sector);
            let position = if (sector, id) == (0, 0) {
                [-0.22, 0., 0.12]
            } else if (sector, id) == (0, 1) {
                [0.47, 0.06, -0.45]
            } else if (sector, id) == (1, 0) {
                [0., 0., 0.]
            } else {
                [
                    random(seed, s, i, 1) * 1.8 - 0.9,
                    random(seed, s, i, 2) * 0.38 - 0.19,
                    random(seed, s, i, 3) * 1.8 - 0.9,
                ]
            };
            System {
                objects: celestial()
                    .iter()
                    .filter(|o| o.sector == sector && o.system == key)
                    .map(|o| o.id.as_str())
                    .collect(),
                name: if bodies.is_empty() {
                    key.to_uppercase()
                } else {
                    name.into()
                },
                id: key,
                position,
                bodies: if bodies.is_empty() {
                    (0..planet_count(seed, sector, id))
                        .map(|index| {
                            planet_id(sector, id, index, planet_kind(seed, sector, id, index))
                        })
                        .collect()
                } else {
                    bodies.iter().map(|id| id.to_string()).collect()
                },
            }
        })
        .collect();
    Ok(json!({"seed": seed, "sector": sector, "sectors": sectors, "systems": systems}))
}

fn lerp(a: f32, b: f32, t: f32) -> f32 {
    a + (b - a) * t
}

fn noise(seed: u32, x: f32, y: f32, z: f32) -> f32 {
    let ix = x.floor() as i32;
    let iy = y.floor() as i32;
    let iz = z.floor() as i32;
    let fade = |t: f32| t * t * (3. - 2. * t);
    let fx = fade(x - ix as f32);
    let fy = fade(y - iy as f32);
    let fz = fade(z - iz as f32);
    let row = |a, b| lerp(random(seed, ix, a, b), random(seed, ix + 1, a, b), fx);
    lerp(
        lerp(row(iy, iz), row(iy + 1, iz), fy),
        lerp(row(iy, iz + 1), row(iy + 1, iz + 1), fy),
        fz,
    )
}

fn fbm(seed: u32, p: [f32; 3], scale: f32) -> f32 {
    let mut sum = 0.;
    let mut weight = 1.;
    let mut norm = 0.;
    let mut frequency = scale;
    for i in 0..4 {
        sum += weight
            * noise(
                seed.wrapping_add(i * 101),
                p[0] * frequency,
                p[1] * frequency,
                p[2] * frequency,
            );
        norm += weight;
        frequency *= 2.1;
        weight *= 0.48;
    }
    sum / norm
}

fn direction(face: usize, u: f32, v: f32) -> [f32; 3] {
    let p = match face {
        0 => [1., v, -u],
        1 => [-1., v, u],
        2 => [u, 1., -v],
        3 => [u, -1., v],
        4 => [u, v, 1.],
        _ => [-u, v, -1.],
    };
    let length = (p[0] * p[0] + p[1] * p[1] + p[2] * p[2]).sqrt();
    [p[0] / length, p[1] / length, p[2] / length]
}

fn body_kind(body: &str) -> Result<u32, String> {
    match body {
        "terra" => Ok(0),
        "moon" => Ok(1),
        "mars" => Ok(2),
        "tide_garden" => Ok(3),
        "stone_ring" => Ok(4),
        "mercury" => Ok(5),
        "venus" => Ok(6),
        "jupiter" => Ok(7),
        "saturn" => Ok(8),
        "uranus" => Ok(9),
        "neptune" => Ok(10),
        "monsoon" => Ok(11),
        "pelagos" => Ok(12),
        "spire" => Ok(13),
        "rime" => Ok(14),
        "viridia" => Ok(15),
        "glacia" => Ok(16),
        "haze" => Ok(17),
        "saffron" => Ok(18),
        "cinder" => Ok(19),
        "vitriol" => Ok(20),
        "twilight" => Ok(21),
        "anvil" => Ok(22),
        "drifter" => Ok(23),
        "prism" => Ok(24),
        "halite" => Ok(25),
        "onyx" => Ok(26),
        "bismuth" => Ok(27),
        "aurum" => Ok(28),
        "opal" => Ok(29),
        "lumen" => Ok(30),
        "lotus" => Ok(31),
        "kelp" => Ok(32),
        "mycelia" => Ok(33),
        "amber" => Ok(34),
        "lagoon" => Ok(35),
        "tempest" => Ok(36),
        "cirrus" => Ok(37),
        "eclipse" => Ok(38),
        "zephyr" => Ok(39),
        "wisp" => Ok(40),
        "ion" => Ok(41),
        "basalt" => Ok(42),
        "brine" => Ok(43),
        "scar" => Ok(44),
        "fumarole" => Ok(45),
        "noctis" => Ok(46),
        "dust" => Ok(47),
        _ => Err("Unknown surface body".into()),
    }
}

fn sample(seed: u32, kind: u32, p: [f32; 3]) -> (u32, f32, u32) {
    let broad = fbm(seed, p, 2.5);
    let detail = fbm(seed.wrapping_add(205), p, 12.);
    let moisture = fbm(seed.wrapping_add(317), p, 5.5);
    let land_threshold = match kind {
        3 => 0.57,
        11 => 0.53,
        12 => 0.72,
        14 => 0.44,
        15 => 0.42,
        17 => 0.58,
        20 => 0.52,
        21 => 0.48,
        30 => 0.61,
        31 | 33 | 34 => 0.43,
        32 => 0.55,
        35 => 0.65,
        43 => 0.46,
        _ => 0.51,
    };
    let mut land = broad + (detail - 0.5) * 0.12 - land_threshold;
    // Terra's established region occupies the front-facing geographic envelope.
    if kind == 0 && p[2] > 0.90 {
        let original = land;
        land = land.max(0.025 + (0.31 - p[0].abs() - p[1].abs()) * 0.20);
        let u = p[0].atan2(p[2]) / 0.65 + 0.5;
        let v = 0.5 - p[1].asin() / 0.65;
        let river = 0.43 + (v * 8.).sin() * 0.055 + (v * 36.).sin() * 0.004;
        let coast =
            0.85 - (v * 7.).sin() * 0.058 + (detail - 0.5) * 0.048 + (v * 39.).sin() * 0.006;
        let delta = ((u - river).abs() - 0.028).min(coast - u);
        let influence = ((p[2] - 0.90) * 25.).clamp(0., 1.);
        let blend = influence * influence * (3. - 2. * influence);
        land = original + (land.min(delta * 0.65) - original) * blend;
    }
    let (height, biome) = match kind {
        1 | 5 => (
            (detail * 9. + broad * 5.) as u32,
            if detail < 0.41 { 7 } else { 8 },
        ),
        2 => (
            ((broad * 10. + detail * 4.) as u32),
            if broad > 0.62 { 8 } else { 9 },
        ),
        4 => (
            ((detail * 9. + broad * 7.) as u32),
            if broad > 0.57 { 8 } else { 10 },
        ),
        // Cloud decks have no accessible ground.
        6..=10 | 36..=41 => (0, 8),
        13 | 24 | 29 => (((1. - (broad * 2. - 1.).abs()) * detail * 24.) as u32, 5),
        16 | 23 | 46 => ((detail * 4. + broad * 4.) as u32, 6),
        18 | 25 | 44 | 47 => ((detail * 3. + broad * 11.) as u32, 9),
        19 | 26 | 28 | 42 | 45 => ((detail * 10. + broad * 10.) as u32, 8),
        22 | 27 => ((broad * 5.) as u32, 10),
        _ if p[1].abs() > 0.94 => (1, 6),
        _ if land <= -0.032 => (0, 0),
        _ if land <= 0. => (0, 1),
        _ if land < 0.012 => (1, 2),
        _ => {
            let height = (land * 48. + detail * 2.).clamp(1., 18.) as u32;
            let biome = if height > 11 {
                5
            } else if moisture < 0.39 {
                4
            } else {
                3
            };
            (height, biome)
        }
    };
    // Terra's campaign sites share the city's warm desert substrate.
    // Keep oceans and the existing river visible through the transition.
    let biome = if kind == 0 && p[2] > 0.875 + 0.12 * (moisture - 0.5) && biome > 2 {
        if detail < 0.36 {
            12
        } else {
            11
        }
    } else {
        biome
    };
    let variant = (detail * 7.) as u32;

    let relief = if matches!(
        kind,
        0 | 3 | 11 | 12 | 14 | 15 | 17 | 20 | 21 | 30..=35 | 43
    ) {
        if biome < 2 {
            0.
        } else {
            (land * 0.65).clamp(0., 0.29)
        }
    } else {
        height as f32 * 0.012
    };
    // Continuous shore distance avoids stair steps from interpolating biome IDs.
    let shore = if matches!(
        kind,
        0 | 3 | 11 | 12 | 14 | 15 | 17 | 20 | 21 | 30..=35 | 43
    ) && biome != 6
    {
        (45. - land * 2200.).clamp(0., 200.).round() as u32
    } else {
        0
    };
    (height | biome << 8 | variant << 16, relief, shore)
}

pub(crate) fn surface_sample(seed:u32,body:&str,direction:[f32;3])->Result<u32,String>{
    let (kind,seed)=terrain_identity(seed,body)?;
    Ok(sample(seed,kind,direction).0)
}

/// Dyadic coordinates keep shared vertices identical across parent/child tiles.
/// A one-sample border supplies normals without a neighbor dependency.
pub fn tile(seed: u32, body: &str, face: u8, depth: u8, x: u16, y: u16) -> Result<Value, String> {
    let (kind, seed) = terrain_identity(seed, body)?;
    if face >= 6 || depth > 7 || x >= 1 << depth || y >= 1 << depth {
        return Err("Invalid surface address".into());
    }

    let step = 2. / (24u32 << depth) as f32;
    let mut cells = Vec::with_capacity(27 * 27);
    for row in -1..=25 {
        for col in -1..=25 {
            let p = direction(
                face.into(),
                (i32::from(x) * 24 + col) as f32 * step - 1.,
                (i32::from(y) * 24 + row) as f32 * step - 1.,
            );
            let (packed, h, shore) = sample(seed, kind, p);
            cells.push(shore | (packed & 0xfff00) | (((h * 10000.).round() as u32) << 20));
        }
    }
    Ok(json!({"cells":cells,"seed":seed}))
}

/// Compact cube-face cells: low byte relief step, next byte biome, high byte
/// color variant. Render workers expand these into geometry without simulating.
pub fn surface(seed: u32, body: &str, resolution: u16) -> Result<Value, String> {
    let (kind, seed) = terrain_identity(seed, body)?;
    if ![24, 48, 96].contains(&resolution) {
        return Err("Unsupported surface resolution".into());
    }

    let n = usize::from(resolution);
    let step = 2. / n as f32;
    let mut cells = Vec::with_capacity(6 * n * n);
    for face in 0..6 {
        for y in 0..n {
            for x in 0..n {
                let p = direction(
                    face,
                    -1. + (x as f32 + 0.5) * step,
                    -1. + (y as f32 + 0.5) * step,
                );
                cells.push(sample(seed, kind, p).0);
            }
        }
    }
    Ok(json!({"body":body,"resolution":resolution,"cells":cells}))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn all_systems_have_stable_distinct_worlds() {
        let mut ids = std::collections::BTreeSet::new();
        let mut systems = 0;
        for sector in 0..SECTOR_COUNT {
            let data = atlas(1842, sector).unwrap();
            for (slot, system) in data["systems"].as_array().unwrap().iter().enumerate() {
                systems += 1;
                let bodies = system["bodies"].as_array().unwrap();
                assert!(!bodies.is_empty());
                if authored(sector, slot as u16) {
                    continue;
                }
                assert!((3..=6).contains(&bodies.len()));
                let mut kinds = std::collections::BTreeSet::new();
                for id in bodies {
                    let id = id.as_str().unwrap();
                    assert!(ids.insert(id.to_owned()));
                    assert!(kinds.insert(terrain_identity(1842, id).unwrap().0));
                }
            }
        }
        assert_eq!(systems, 2048);
        for bad in [
            "s64-1:0:7",
            "s0-0:0:8",
            "s1-32:0:6",
            "s2-3:7:6",
            "s2-3:0:49",
            "s2-3:0:8:x",
        ] {
            assert!(terrain_identity(1842, bad).is_err());
        }
        let first = atlas(1842, 8).unwrap();
        let id = first["systems"][3]["bodies"][0].as_str().unwrap();
        assert_ne!(
            first["systems"][3]["bodies"],
            atlas(18, 8).unwrap()["systems"][3]["bodies"]
        );
        assert_eq!(
            surface(1842, id, 24).unwrap(),
            surface(1842, id, 24).unwrap()
        );
    }

    #[test]
    fn celestial_records_have_one_host_and_no_landing_rights() {
        let mut ids = std::collections::BTreeSet::new();
        for sector in 0..5 {
            let chart = atlas(1842, sector).unwrap();
            for system in chart["systems"].as_array().unwrap() {
                for object in system["objects"].as_array().unwrap() {
                    let id = object.as_str().unwrap();
                    assert!(ids.insert(id.to_owned()));
                    assert!(terrain_identity(1842, id).is_err());
                }
            }
        }
        assert_eq!(ids.len(), 24);
    }

    #[test]
    fn additional_worlds_have_stable_surfaces() {
        let mut kinds = std::collections::BTreeSet::new();
        for sector in [0, 1] {
            let chart = atlas(1842, sector).unwrap();
            for system in chart["systems"].as_array().unwrap() {
                for entry in system["bodies"].as_array().unwrap() {
                    let body = entry.as_str().unwrap();
                    if body == "earth_orbit" {
                        continue;
                    }
                    if body.contains(':') {
                        continue;
                    }
                    assert!(kinds.insert(body_kind(body).unwrap()));
                    let first = surface(1842, body, 24).unwrap();
                    assert_eq!(first, surface(1842, body, 24).unwrap());
                    assert_eq!(first["cells"].as_array().unwrap().len(), 6 * 24 * 24);
                }
            }
        }
        assert_eq!(kinds.len(), 48);
    }

    #[test]
    fn catalog_is_bounded_and_preserves_legacy_destinations() {
        let home = atlas(1842, 0).unwrap();
        assert_eq!(home, atlas(1842, 0).unwrap());
        assert_eq!(home["sectors"].as_array().unwrap().len(), 64);
        assert_eq!(home["systems"].as_array().unwrap().len(), 32);
        assert_eq!(home["systems"][0]["bodies"][2], "moon");
        assert_eq!(home["systems"][1]["bodies"][0], "tide_garden");
        assert_eq!(
            atlas(1842, 1).unwrap()["systems"][0]["bodies"][0],
            "stone_ring"
        );
        assert!(atlas(1842, SECTOR_COUNT).is_err());
    }

    #[test]
    fn neighboring_tiles_share_edges_and_reject_bad_addresses() {
        let a = tile(1842, "terra", 4, 1, 0, 0).unwrap();
        let b = tile(1842, "terra", 4, 1, 1, 0).unwrap();
        let root = tile(1842, "terra", 4, 0, 0, 0).unwrap();
        for i in 1..=25 {
            assert_eq!(a["cells"][27 * i + 25], b["cells"][27 * i + 1]);
            if i % 2 == 1 {
                assert_eq!(
                    a["cells"][27 * i + 25],
                    root["cells"][27 * (i / 2 + 1) + 13]
                );
            }
        }
        let east = tile(1842, "terra", 0, 0, 0, 0).unwrap();
        for row in 1..=25 {
            assert_eq!(root["cells"][row * 27 + 25], east["cells"][row * 27 + 1]);
        }
        assert!(tile(0, "unknown", 4, 0, 0, 0).is_err());
        assert!(tile(0, "terra", 4, 8, 0, 0).is_err());
        assert!(tile(0, "terra", 6, 0, 0, 0).is_err());
        assert!(tile(0, "terra", 4, 1, 2, 0).is_err());
    }
    #[test]
    fn body_surface_is_seeded_and_resolution_bounded() {
        let terra = surface(1842, "terra", 24).unwrap();
        assert_eq!(terra["cells"].as_array().unwrap().len(), 6 * 24 * 24);
        assert_eq!(terra, surface(1842, "terra", 24).unwrap());
        assert_ne!(terra["cells"], surface(1842, "moon", 24).unwrap()["cells"]);
        assert!(surface(0, "moon", 1000).is_err());
        assert!(surface(0, "earth_orbit", 24).is_err());
    }
}
