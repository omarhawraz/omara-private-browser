use calamine::{open_workbook_auto, Data, Reader};
use docx_rs::{Docx, Paragraph, Run};
use rust_xlsxwriter::Workbook;
use std::fs::File;
use std::io::Write;
use std::path::Path;

#[derive(Clone, Debug)]
pub struct SheetGrid {
    pub name: String,
    pub rows: Vec<Vec<String>>,
}

#[derive(Clone, Debug)]
pub struct WordDoc {
    pub title: String,
    pub paragraphs: Vec<String>,
}

/// Evaluates basic spreadsheet formulas (=SUM(A1:A5), =AVERAGE(A1:A5), =MIN(...), =MAX(...), =A1-B1)
pub fn evaluate_cell(rows: &[Vec<String>], raw: &str) -> String {
    let trimmed = raw.trim();
    if !trimmed.starts_with('=') {
        return trimmed.to_string();
    }
    let expr = trimmed[1..].trim().to_ascii_uppercase();

    for (fn_name, mode) in [
        ("SUM(", "sum"),
        ("AVERAGE(", "avg"),
        ("MIN(", "min"),
        ("MAX(", "max"),
    ] {
        if expr.starts_with(fn_name) && expr.ends_with(')') {
            let inner = &expr[fn_name.len()..expr.len() - 1];
            let nums = collect_range_numbers(rows, inner);
            if nums.is_empty() {
                return "0".into();
            }
            let value = match mode {
                "sum" => nums.iter().sum::<f64>(),
                "avg" => nums.iter().sum::<f64>() / nums.len() as f64,
                "min" => nums.iter().copied().fold(f64::INFINITY, f64::min),
                "max" => nums.iter().copied().fold(f64::NEG_INFINITY, f64::max),
                _ => 0.0,
            };
            return format_number(value);
        }
    }

    // Simple binary cell operation: e.g., =C2-D2 or =C2*12
    for op in ['+', '-', '*', '/'] {
        if let Some((lhs, rhs)) = expr.split_once(op) {
            let a = resolve_operand(rows, lhs.trim());
            let b = resolve_operand(rows, rhs.trim());
            let res = match op {
                '+' => a + b,
                '-' => a - b,
                '*' => a * b,
                '/' => if b.abs() > f64::EPSILON { a / b } else { 0.0 },
                _ => 0.0,
            };
            return format_number(res);
        }
    }

    trimmed.to_string()
}

fn format_number(v: f64) -> String {
    if (v - v.round()).abs() < 1e-6 {
        format!("{}", v.round() as i64)
    } else {
        format!("{v:.2}")
    }
}

fn parse_cell_ref(token: &str) -> Option<(usize, usize)> {
    let col_part: String = token.chars().take_while(|c| c.is_ascii_alphabetic()).collect();
    let row_part: String = token.chars().skip(col_part.len()).collect();
    if col_part.is_empty() || row_part.is_empty() {
        return None;
    }
    let mut col = 0usize;
    for ch in col_part.bytes() {
        col = col * 26 + (ch.to_ascii_uppercase() - b'A' + 1) as usize;
    }
    let row: usize = row_part.parse().ok()?;
    if row == 0 || col == 0 {
        return None;
    }
    Some((row - 1, col - 1))
}

fn resolve_operand(rows: &[Vec<String>], token: &str) -> f64 {
    if let Ok(n) = token.parse::<f64>() {
        return n;
    }
    if let Some((r, c)) = parse_cell_ref(token) {
        if let Some(val) = rows.get(r).and_then(|row| row.get(c)) {
            if !val.trim().starts_with('=') {
                return val.trim().replace(',', "").parse::<f64>().unwrap_or(0.0);
            }
            return evaluate_cell(rows, val).parse::<f64>().unwrap_or(0.0);
        }
    }
    0.0
}

fn collect_range_numbers(rows: &[Vec<String>], range: &str) -> Vec<f64> {
    let Some((start, end)) = range.split_once(':') else {
        return vec![resolve_operand(rows, range.trim())];
    };
    let (Some((r1, c1)), Some((r2, c2))) = (parse_cell_ref(start.trim()), parse_cell_ref(end.trim())) else {
        return Vec::new();
    };
    let mut out = Vec::new();
    for r in r1.min(r2)..=r1.max(r2) {
        for c in c1.min(c2)..=c1.max(c2) {
            if let Some(cell) = rows.get(r).and_then(|row| row.get(c)) {
                let evaluated = if cell.trim().starts_with('=') {
                    evaluate_cell(rows, cell)
                } else {
                    cell.clone()
                };
                if let Ok(num) = evaluated.trim().replace(',', "").parse::<f64>() {
                    out.push(num);
                }
            }
        }
    }
    out
}

pub fn load_excel_file(path: &Path) -> Result<Vec<SheetGrid>, String> {
    let mut workbook = open_workbook_auto(path).map_err(|e| format!("Failed opening workbook: {e}"))?;
    let mut sheets = Vec::new();
    for name in workbook.sheet_names().to_vec() {
        if let Ok(range) = workbook.worksheet_range(&name) {
            let rows = range
                .rows()
                .map(|row| {
                    row.iter()
                        .map(|cell| match cell {
                            Data::Empty => String::new(),
                            other => other.to_string(),
                        })
                        .collect()
                })
                .collect();
            sheets.push(SheetGrid { name, rows });
        }
    }
    Ok(sheets)
}

pub fn save_excel_file(path: &Path, sheets: &[SheetGrid]) -> Result<(), String> {
    let mut workbook = Workbook::new();
    for sheet in sheets {
        let ws = workbook.add_worksheet();
        ws.set_name(&sheet.name)
            .map_err(|e| format!("Invalid sheet name: {e}"))?;
        for (r, row) in sheet.rows.iter().enumerate() {
            for (c, raw) in row.iter().enumerate() {
                let value = evaluate_cell(&sheet.rows, raw);
                if let Ok(num) = value.parse::<f64>() {
                    ws.write_number(r as u32, c as u16, num)
                        .map_err(|e| e.to_string())?;
                } else {
                    ws.write_string(r as u32, c as u16, &value)
                        .map_err(|e| e.to_string())?;
                }
            }
        }
    }
    workbook.save(path).map_err(|e| format!("Failed writing Excel file: {e}"))
}

pub fn load_csv_file(path: &Path) -> Result<SheetGrid, String> {
    let mut reader = csv::ReaderBuilder::new()
        .has_headers(false)
        .from_path(path)
        .map_err(|e| format!("Failed reading CSV: {e}"))?;
    let mut rows = Vec::new();
    for record in reader.records() {
        let rec = record.map_err(|e| e.to_string())?;
        rows.push(rec.iter().map(str::to_string).collect());
    }
    Ok(SheetGrid {
        name: "CSV Sheet".into(),
        rows,
    })
}

pub fn save_docx_file(path: &Path, doc: &WordDoc) -> Result<(), String> {
    let mut builder = Docx::new();
    builder = builder.add_paragraph(
        Paragraph::new().add_run(Run::new().add_text(&doc.title).bold().size(32)),
    );
    for para in &doc.paragraphs {
        builder = builder.add_paragraph(Paragraph::new().add_run(Run::new().add_text(para)));
    }
    let mut file = File::create(path).map_err(|e| format!("Cannot create .docx file: {e}"))?;
    builder
        .build()
        .pack(&mut file)
        .map_err(|e| format!("Failed encoding .docx file: {e}"))?;
    file.flush().map_err(|e| e.to_string())
}
