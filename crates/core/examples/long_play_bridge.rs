//! Headless test driver over the same public engine commands used by Wasm.
use pixel_core as core;
use serde_json::{json, Value};
use std::io::{self, BufRead, Write};

fn report() -> Value {
    // The public ABI exposes the current report buffer until the next engine call.
    let values = unsafe { std::slice::from_raw_parts(core::population_report(), 52) };
    json!({"tick": values[0], "count": values[1], "net": values[6]})
}

fn main() -> io::Result<()> {
    let mut output = io::stdout().lock();
    for line in io::stdin().lock().lines() {
        let line = line?;
        let request: Value = serde_json::from_str(&line).unwrap();
        let response = match request["op"].as_str().unwrap() {
            "initialize" => {
                let size = request["size"].as_u64().unwrap() as usize;
                let seed = request["seed"].as_u64().unwrap() as u32;
                // The caller owns neither pointer nor its lifetime: populate all lots once.
                unsafe { std::ptr::write_bytes(core::kinds_ptr(size), 255, size * size) };
                core::init_population(0, seed, size);
                let rules = &request["rules"];
                core::set_profile_rules(
                    rules["frequency"].as_u64().unwrap() as u8,
                    rules["severity"].as_u64().unwrap() as u8,
                    rules["support"].as_u64().unwrap() as u8,
                    rules["wear"].as_u64().unwrap() as u8,
                    rules["disasters"].as_bool().unwrap(),
                    rules["incidents"].as_bool().unwrap(),
                    rules["eventGroups"].as_u64().unwrap() as u8,
                );
                json!({"ok": true})
            }
            "command" => {
                let bytes = serde_json::to_vec(&request["command"]).unwrap();
                unsafe {
                    std::ptr::copy_nonoverlapping(
                        bytes.as_ptr(),
                        core::command_ptr(bytes.len()),
                        bytes.len(),
                    );
                }
                let length = core::management_command();
                let bytes =
                    unsafe { std::slice::from_raw_parts(core::command_ptr(length), length) };
                output.write_all(bytes)?;
                writeln!(output)?;
                output.flush()?;
                continue;
            }
            "advance" => {
                core::advance_population_headless(request["ticks"].as_u64().unwrap(), [44., 44., 200., 150.]);
                report()
            }
            "advance_rendered" => {
                for _ in 0..request["ticks"].as_u64().unwrap() {
                    core::tick_population(44., 44., 200., 150.);
                }
                report()
            }
            "inspect" => report(),
            "load" => {
                let bytes = std::fs::read(request["path"].as_str().unwrap())?;
                let size = request["size"].as_u64().unwrap() as usize;
                let count = request["count"].as_u64().unwrap() as usize;
                unsafe {
                    std::ptr::copy_nonoverlapping(
                        bytes.as_ptr(),
                        core::snapshot_ptr(bytes.len()),
                        bytes.len(),
                    );
                }
                json!({"valid": core::snapshot_load(size, count)})
            }
            "snapshot" => {
                let count = report()["count"].as_f64().unwrap() as usize;
                let bytes = core::snapshot_save();
                if let Some(path) = request["path"].as_str() {
                    let data =
                        unsafe { std::slice::from_raw_parts(core::snapshot_ptr(bytes), bytes) };
                    std::fs::write(path, data)?;
                }
                let valid = core::snapshot_load(core::population_size(), count);
                json!({"bytes": bytes, "valid": valid})
            }
            _ => json!({"error": "Unknown playtest operation"}),
        };
        writeln!(output, "{response}")?;
        output.flush()?;
    }
    Ok(())
}
