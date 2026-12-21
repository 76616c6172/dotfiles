//! JSON adapter to the unmodified upstream engine. No filesystem or network access.
use exhash::{Address, BufferCommand, CommandField, LnHash, Subcommand};
use serde::Deserialize;
use serde_json::{Value, json};
use std::{collections::HashMap, io::{self, Read}};

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct File { id: String, name: String, text: String }
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Edit {
    file: String,
    cell: Option<String>,
    fields: Vec<CommandField>,
    destination_file: Option<String>,
    destination_cell: Option<String>,
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Request {
    action: String,
    files: Vec<File>,
    #[serde(default)] commands: Vec<Edit>,
    cell: Option<String>,
    offset: Option<usize>,
    limit: Option<usize>,
    pattern: Option<String>,
    language: Option<String>,
    #[serde(default = "default_sw")] shift_width: usize,
}
fn default_sw() -> usize { 4 }
type Result<T> = std::result::Result<T, Box<dyn std::error::Error>>;
fn fail<T>(message: impl Into<String>) -> Result<T> { Err(message.into().into()) }

fn cell_index(nb: &Value, id: &str) -> Result<usize> {
    let cells = nb["cells"].as_array().ok_or("notebook cells must be an array")?;
    let matches: Vec<_> = cells.iter().enumerate().filter(|(_, c)| c["id"].as_str().is_some_and(|s| s.starts_with(id))).collect();
    if let Some((i, _)) = matches.iter().find(|(_, c)| c["id"].as_str() == Some(id)) { return Ok(*i); }
    match matches.as_slice() {
        [(i, _)] => Ok(*i),
        [] => fail(format!("No notebook cell matches {id:?}")),
        _ => fail(format!("Ambiguous notebook cell prefix {id:?}")),
    }
}
fn cell_text(cell: &Value) -> Result<String> {
    match &cell["source"] {
        Value::String(s) => Ok(s.clone()),
        Value::Array(a) => Ok(a.iter().map(|v| v.as_str().ok_or("cell source must contain strings")).collect::<std::result::Result<Vec<_>, _>>()?.concat()),
        _ => fail("cell source must be a string or array"),
    }
}
fn normal(text: &str) -> String { text.strip_prefix('\u{feff}').unwrap_or(text).replace("\r\n", "\n") }
fn restored(lines: &[String], original: &str) -> String {
    let lf = original.replace("\r\n", "");
    let ending = if original.contains("\r\n") && !lf.contains('\n') { "\r\n" } else { "\n" };
    let mut text = lines.join(ending);
    if !lines.is_empty() && (original.is_empty() || original.ends_with('\n')) { text.push_str(ending); }
    if original.starts_with('\u{feff}') { text.insert(0, '\u{feff}'); }
    text
}

struct Buffer { key: String, file: usize, cell: Option<usize>, original: String }
struct Workspace<'a> { files: &'a [File], notebooks: HashMap<usize, Value>, buffers: Vec<Buffer> }
impl<'a> Workspace<'a> {
    fn target(&mut self, id: &str, cell: Option<&str>) -> Result<String> {
        let file = self.files.iter().position(|f| f.id == id).ok_or("unknown file id")?;
        let (cell, original) = if let Some(id) = cell {
            if !self.notebooks.contains_key(&file) { self.notebooks.insert(file, serde_json::from_str(&self.files[file].text)?); }
            let nb = &self.notebooks[&file];
            let index = cell_index(nb, id)?;
            (Some(index), cell_text(&nb["cells"][index])?)
        } else { (None, self.files[file].text.clone()) };
        if let Some(b) = self.buffers.iter().find(|b| b.file == file && b.cell == cell) { return Ok(b.key.clone()); }
        if self.buffers.iter().any(|b| b.file == file && b.cell.is_some() != cell.is_some()) {
            return fail("Cannot mix raw notebook edits and cell edits in one call");
        }
        let key = self.buffers.len().to_string();
        self.buffers.push(Buffer { key: key.clone(), file, cell, original });
        Ok(key)
    }
    fn label(&self, b: &Buffer) -> String {
        let name = &self.files[b.file].name;
        match b.cell { Some(i) => format!("{name} [cell {}]", self.notebooks[&b.file]["cells"][i]["id"].as_str().unwrap_or("?")), None => name.clone() }
    }
}
fn edits(req: Request) -> Result<Value> {
    let mut ws = Workspace { files: &req.files, notebooks: HashMap::new(), buffers: vec![] };
    let mut commands = vec![];
    for e in &req.commands {
        let target = ws.target(&e.file, e.cell.as_deref())?;
        let mut fields = e.fields.clone();
        // Upstream's file-aware API allows the zero destination. Its public local
        // parser doesn't; construct exactly the same typed destination here.
        let zero_dest = matches!(fields.as_slice(), [_, CommandField::Str(op), CommandField::Str(dest)] if matches!(op.as_str(), "m" | "t") && dest == "0|AA|");
        if zero_dest { fields[2] = CommandField::Str("$".into()); }
        let mut command = exhash::command_from_fields(&fields)?;
        if zero_dest {
            let dest = Address::LnHash(LnHash { lineno: 0, hash: 0 });
            command.cmd = match command.cmd { Subcommand::Move { .. } => Subcommand::Move { dest }, _ => Subcommand::Copy { dest } };
        }
        let destination = if matches!(command.cmd, Subcommand::Move { .. } | Subcommand::Copy { .. }) {
            Some(ws.target(e.destination_file.as_deref().unwrap_or(&e.file), e.destination_cell.as_deref().or(if e.destination_file.is_none() { e.cell.as_deref() } else { None }))?)
        } else { None };
        commands.push(BufferCommand { target, command, destination });
    }
    let input = ws.buffers.iter().map(|b| (b.key.clone(), normal(&b.original))).collect();
    let results = exhash::edit_buffers_with_sw(input, commands, req.shift_width)?;
    let mut changes: HashMap<usize, String> = HashMap::new();
    let mut changed_notebooks = vec![];
    let mut report = String::new();
    for (b, result) in ws.buffers.iter().zip(results) {
        let label = ws.label(b);
        let original: Vec<_> = result.original_text.lines().collect();
        let changed = original.iter().copied().ne(result.result.lines.iter().map(String::as_str));
        let diff = result.result.format_diff(&original, 2);
        if !diff.is_empty() { report.push_str(&diff.replacen("--- original\n+++ modified\n", &format!("--- {label}\n+++ {label}\n"), 1)); }
        let printed = result.result.format_printed();
        if !printed.is_empty() { report.push_str(&format!("# printed {label}\n{printed}")); }
        if !changed { continue; }
        let text = restored(&result.result.lines, &b.original);
        if let Some(i) = b.cell {
            let nb = ws.notebooks.get_mut(&b.file).unwrap();
            nb["cells"][i]["source"] = if nb["cells"][i]["source"].is_array() {
                json!(text.split_inclusive('\n').collect::<Vec<_>>())
            } else { json!(text) };
            changed_notebooks.push(b.file);
        } else { changes.insert(b.file, text); }
    }
    for i in changed_notebooks { changes.insert(i, String::from_utf8(exhash::notebook_text(&ws.notebooks[&i])?)?); }
    let mut changes: Vec<_> = changes.into_iter().collect();
    changes.sort_by_key(|(i, _)| *i);
    Ok(json!({"text": report, "changes": changes.into_iter().map(|(i,text)| json!({"id":req.files[i].id,"text":text})).collect::<Vec<_>>()}))
}
fn source(req: &Request) -> Result<String> {
    let file = req.files.first().ok_or("a file is required")?;
    if let Some(id) = &req.cell {
        let nb: Value = serde_json::from_str(&file.text)?;
        cell_text(&nb["cells"][cell_index(&nb, id)?])
    } else { Ok(file.text.clone()) }
}
fn read(req: Request) -> Result<Value> {
    let text = normal(&source(&req)?);
    let lines: Vec<_> = text.lines().collect();
    let offset = req.offset.unwrap_or(1);
    let limit = req.limit.unwrap_or(2000).min(2000);
    if offset == 0 || limit == 0 { return fail("offset and limit must be positive"); }
    let selected = if let Some(pat) = &req.pattern {
        let fields = [CommandField::Str("%".into()), CommandField::Str("g".into()), CommandField::Str(pat.clone()), CommandField::Seq(vec![CommandField::Str("p".into())])];
        exhash::edit_text(&text, &[exhash::command_from_fields(&fields)?])?.printed
    } else { (1..=lines.len()).collect() };
    let numbers: Vec<_> = selected.into_iter().filter(|n| *n >= offset).take(limit + 1).collect();
    let next = numbers.get(limit).copied();
    let output = numbers.iter().take(limit).map(|&n| format!("{}{line}", exhash::format_lnhash(n, lines[n-1]), line=lines[n-1])).collect::<Vec<_>>().join("\n");
    Ok(json!({"text":output,"totalLines":lines.len(),"nextOffset":next}))
}
fn outline(req: Request) -> Result<Value> {
    let file = req.files.first().ok_or("a file is required")?;
    if req.cell.is_none() && file.name.ends_with(".ipynb") {
        let nb: Value = serde_json::from_str(&file.text)?;
        let cells = nb["cells"].as_array().ok_or("notebook cells must be an array")?.iter().map(|c| {
            let text = cell_text(c)?;
            Ok(json!({"id":c["id"],"type":c["cell_type"],"lines":text.lines().count(),"preview":text.lines().next().unwrap_or("").chars().take(120).collect::<String>()}))
        }).collect::<Result<Vec<_>>>()?;
        return Ok(json!({"cells":cells}));
    }
    let text = normal(&source(&req)?);
    let lines: Vec<_> = text.lines().collect();
    let (rows, links) = if let Some(lang) = &req.language { (exhash::scan_code(&text, lang)?, vec![]) } else { exhash::scan_md(&text, true) };
    let sections = rows.into_iter().map(|r| {
        json!({"level":r.level,"title":r.title,"start":r.start_line,"end":r.end_line,
            "address":format!("{},{}",exhash::format_lnhash(r.start_line,lines[r.start_line-1]),exhash::format_lnhash(r.end_line,lines[r.end_line-1])),
            "preview":lines[r.start_line-1].chars().take(160).collect::<String>()})
    }).collect::<Vec<_>>();
    Ok(json!({"sections":sections,"links":links.into_iter().map(|l| json!({"number":l.n,"text":l.txt,"url":l.url,"line":l.line})).collect::<Vec<_>>(),"totalLines":lines.len()}))
}
fn run() -> Result<Value> {
    let mut input = String::new(); io::stdin().read_to_string(&mut input)?;
    let req: Request = serde_json::from_str(&input)?;
    match req.action.as_str() { "read" => read(req), "edit" => edits(req), "outline" => outline(req), _ => fail("unknown action") }
}
fn main() {
    let output = match run() { Ok(value) => value, Err(e) => json!({"error":e.to_string()}) };
    println!("{}", output);
}
