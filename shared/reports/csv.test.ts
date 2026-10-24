/**
 * Pruebas de la serialización CSV de reportes (tarjeta 09).
 *
 * Fija las reglas del contrato: BOM UTF-8, separador `;`, una sola línea de
 * encabezado, campos entre comillas con las comillas internas duplicadas, y el formato
 * del nombre de archivo en la zona de la sede.
 */
import { describe, expect, it } from "vitest";
import {
  CSV_BOM,
  HOURS_CSV_HEADER,
  MARKS_CSV_HEADER,
  csvDocument,
  csvRow,
  escapeCsvField,
  reportCsvFilename,
} from "./csv";

describe("escapeCsvField", () => {
  it("deja los campos simples sin comillas", () => {
    expect(escapeCsvField("Sucursal Centro (ejemplo)")).toBe("Sucursal Centro (ejemplo)");
    expect(escapeCsvField("2026-10-19 09:00")).toBe("2026-10-19 09:00");
    expect(escapeCsvField("")).toBe("");
  });

  it("protege los campos con coma", () => {
    expect(escapeCsvField("Marca, revisar")).toBe('"Marca, revisar"');
  });

  it("protege los campos con comilla doble y duplica las comillas internas", () => {
    expect(escapeCsvField('Nota de "emergencia"')).toBe('"Nota de ""emergencia"""');
  });

  it("protege los campos con el separador", () => {
    // Un `;` dentro del campo partiría la fila en dos: queda entre comillas.
    expect(escapeCsvField("a;b")).toBe('"a;b"');
  });

  it("protege los campos con saltos de línea", () => {
    expect(escapeCsvField("línea 1\nlínea 2")).toBe('"línea 1\nlínea 2"');
    expect(escapeCsvField("línea 1\r\nlínea 2")).toBe('"línea 1\r\nlínea 2"');
    expect(escapeCsvField("línea 1\rlínea 2")).toBe('"línea 1\rlínea 2"');
  });

  it("respeta los acentos", () => {
    expect(escapeCsvField("se olvidé de marcar")).toBe("se olvidé de marcar");
  });

  it("protege la combinación de coma y comilla", () => {
    expect(escapeCsvField('llega "tarde", avisó por teléfono')).toBe(
      '"llega ""tarde"", avisó por teléfono"',
    );
  });

  it("neutraliza los campos que Excel leería como fórmula", () => {
    // La comilla simple delante hace que Excel y Google Sheets traten el campo como
    // texto: sin ella abriría =HYPERLINK, =cmd, @SUM, etc.
    expect(escapeCsvField('=HYPERLINK("http://x.com","venta")')).toBe(
      '"\'=HYPERLINK(""http://x.com"",""venta"")"',
    );
    expect(escapeCsvField("=cmd|'/C calc'!A0").startsWith("'")).toBe(true);
    expect(escapeCsvField("+2+SUM(A1)")).toBe("'+2+SUM(A1)");
    expect(escapeCsvField("-2+5")).toBe("'-2+5");
    expect(escapeCsvField("@SUM(A1)")).toBe("'@SUM(A1)");
    expect(escapeCsvField("\tparásito")).toBe("'\tparásito");
    // El retorno de carro, igual que la tab, además activa el entrecomillado después
    // del prefijo: el campo queda `"'\rretorno"` en el archivo.
    expect(escapeCsvField("\rretorno")).toBe('"\'\rretorno"');
  });

  it("neutraliza la fórmula pese a traer caracteres de riesgo", () => {
    // El prefijo va dentro del campo entre comillado: la fila sigue siendo una celda,
    // la coma del ejemplo exige comillas y las internas se duplican.
    expect(escapeCsvField('=SUM(";", 5)')).toBe('"\'=SUM("";"", 5)"');
  });

  it("no convierte las columnas numéricas ni las fechas en texto", () => {
    // Los valores numéricos y de fecha empiezan por dígito: no matchea la fórmula y
    // no llevan prefijo.
    expect(escapeCsvField("510")).toBe("510");
    expect(escapeCsvField("0")).toBe("0");
    expect(escapeCsvField("2026-10-21")).toBe("2026-10-21");
    expect(escapeCsvField("2026-10-21 12:00")).toBe("2026-10-21 12:00");
  });
});

describe("csvRow", () => {
  it("une los campos con punto y coma", () => {
    expect(csvRow(["Sucursal Centro", "Trabajadora", "alta"])).toBe(
      "Sucursal Centro;Trabajadora;alta",
    );
  });

  it("entrecomilla solo los campos que lo necesitan", () => {
    expect(csvRow(["sede,", "trabajador", 'nota "cita"'])).toBe(
      '"sede,";trabajador;"nota ""cita"""',
    );
  });
});

describe("csvDocument", () => {
  it("empieza con BOM UTF-8 y trae el encabezado aunque no haya filas", () => {
    const document = csvDocument(MARKS_CSV_HEADER, []);
    expect(document.charCodeAt(0)).toBe(0xfeff);
    expect(document.startsWith(CSV_BOM + MARKS_CSV_HEADER.join(";"))).toBe(true);
    expect(document.endsWith("\r\n")).toBe(true);
    // Encabezado y nada más: una sola línea de encabezado, sin filas.
    expect(document.trim().split("\r\n")).toEqual([MARKS_CSV_HEADER.join(";")]);
  });

  it("separa encabezado y filas con CRLF y termina con CRLF", () => {
    const document = csvDocument(
      ["sede", "notas"],
      [
        ["Centro", "hola"],
        ["Norte", "chao"],
      ],
    );
    expect(document).toBe(`${CSV_BOM}sede;notas\r\nCentro;hola\r\nNorte;chao\r\n`);
  });

  it("expone los encabezados del contrato de la tarjeta 09", () => {
    expect(MARKS_CSV_HEADER).toEqual([
      "sede",
      "trabajador",
      "codigo",
      "tipo",
      "metodo",
      "garantia",
      "hora_local",
      "offline",
      "en_behalf",
      "nota",
    ]);
    expect(HOURS_CSV_HEADER).toEqual([
      "sede",
      "trabajador",
      "codigo",
      "dia",
      "minutos_trabajados",
      "minutos_regulares",
      "minutos_extras",
      "anomalias",
    ]);
  });
});

describe("reportCsvFilename", () => {
  const SANTIAGO = "America/Santiago";

  it("usa el formato `liteclock-<kind>-<desde>-<hasta>.csv` con días calendario", () => {
    // Medianoche de Santiago: `2026-10-19 00:00−03:00` es `03:00 UTC`. El `to` es la
    // medianoche del lunes siguiente (2026-10-26).
    const monday = Date.UTC(2026, 9, 19, 3, 0);
    const nextMonday = Date.UTC(2026, 9, 26, 3, 0);
    expect(reportCsvFilename("hours", monday, nextMonday, SANTIAGO)).toBe(
      "liteclock-hours-20261019-20261026.csv",
    );
  });

  it("usa el día de la sede, no el día UTC", () => {
    // `2026-01-16 01:30 UTC` es `2026-01-15` en Santiago (UTC−3 en enero).
    const utcInstant = Date.UTC(2026, 0, 16, 1, 30);
    expect(reportCsvFilename("marks", utcInstant, utcInstant, SANTIAGO)).toBe(
      "liteclock-marks-20260115-20260115.csv",
    );
  });
});
