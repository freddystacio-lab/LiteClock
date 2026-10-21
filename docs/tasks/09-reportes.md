# 09 · Reportes y exportación CSV

- Estado: pendiente
- Fase: paralela (O4)
- Ejecutor: free (OpenCode gratuito)
- Depende de: 07, 08
- Rama: feat/09-reportes
- SHA base: (lo completa el coordinador al asignarla)
- Asignada a: (agente y pane de Herdr)

## Objetivo

Que un supervisor vea un resumen del período (personas, días, horas, extras, anomalías) y
exporte a CSV los datos que necesita para planilla o análisis. Al terminar debe existir la
vista de resumen y la exportación con los filtros correctos y el aislamiento por sede.

## Contrato (obligatorio)

### `GET /api/reports/summary?from&to&staffId`

- Requiere `report:read:venue`. Sin ese permiso, `report:read:self` devuelve **solo** el
  resumen del trabajador de la sesión (sin desglose de otros).
- Parámetros: `from` y `to` en epoch ms (obligatorios), `staffId` opcional.
- Respuesta 200:

```ts
{
  from: number;
  to: number;
  totals: {
    workedMinutes: number;
    regularMinutes: number;
    overtimeMinutes: number;
    anomalies: number;
  }
  byStaff: Array<{
    staffId: string;
    fullName: string;
    employeeCode: string;
    workedMinutes: number;
    regularMinutes: number;
    overtimeMinutes: number;
    anomalies: number;
    days: number;
  }>;
  byDay: Array<{ day: string; workedMinutes: number; overtimeMinutes: number }>;
}
```

- `day` es el día local de la **sede** (`venues.timezone`), en formato `YYYY-MM-DD`.
- Todas las cifras salen del motor de la tarjeta 07 (`shared/hours/calc.ts`): **no reimplementes
  el cálculo** aquí.

### `GET /api/reports/export.csv?from&to&staffId&kind`

- `kind` ∈ `marks` | `hours` (obligatorio).
- Requiere `report:read:venue`.
- Respuesta 200 con `Content-Type: text/csv; charset=utf-8` y `Content-Disposition:
  attachment; filename="liteclock-<kind>-<desde>-<hasta>.csv"`.
- **BOM UTF-8 al inicio** (`﻿`) para que Excel respete los acentos.
- Separador `;` y una sola línea de encabezado. Los campos van entre comillas cuando
  contienen coma o comilla doble; las comillas dobles internas se duplican.
- `kind=marks` → una fila por marca: `sede,trabajador,codigo,tipo,metodo,garantia,hora_local,offline,en_behalf,nota`.
  La hora local se formatea en la zona de la sede.
- `kind=hours` → una fila por trabajador y día: `sede,trabajador,codigo,dia,minutos_trabajados,minutos_regulares,minutos_extras,anomalias`.
- Nadie puede exportar datos de otra sede: los filtros se aplican **después** de filtrar por
  la sede de la sesión.

### Pantalla

- Filtros: desde, hasta y persona (opcional).
- Tarjetas de totales (trabajadas, regulares, extras, anomalías).
- Tabla por persona y gráfico simple por día (barras con CSS, sin librería).
- Botón "Exportar CSV" que descarga el archivo con los filtros activos.

## Fuera de alcance (no tocar)

- `package.json`, lockfile, `db/schema.ts`, `db/migrations/`, `env.ts`, `vite.config.ts`, CI.
- `auth.ts`, `shared/auth/**`, `shared/hours/**` (usa el motor existente).
- No instales una librería de gráficos: dibuja con CSS.

## Criterios de aceptación

- [ ] El resumen respeta el aislamiento por sede y el permiso del rol.
- [ ] Las cifras del resumen coinciden con las del motor de la tarjeta 07 (mismo dato, misma
      función).
- [ ] El CSV se abre en Excel con acentos correctos (BOM) y separador `;`.
- [ ] El CSV contiene solo datos de la sede de la sesión.
- [ ] La exportación respeta los mismos filtros que la pantalla.
- [ ] Pantalla legible en móvil y escritorio, sin overflow horizontal.
- [ ] `vp check`, `vp test` y `vp build` en verde.

## Pruebas requeridas

- Unitarias: serialización CSV (escapado de comas, comillas y saltos de línea) y formato del
  nombre de archivo.
- De API: 401, 403, 404 para persona de otra sede, 200 del resumen y del CSV, y verificación
  de que el CSV no contiene filas de otra sede.
- Manual: descarga del CSV con el ejemplo del seed y captura en `.tmp/`.

## Recursos exclusivos

- Puerto de desarrollo: 5109.

## Contexto

- Lee: `AGENTS.md`, `docs/PLAN.md`, `db/schema.ts` (tablas `marks`, `staff`, `venues`),
  `shared/hours/calc.ts` (motor de la tarjeta 07) y `shared/rbac.ts`.
- El motor expone `computeHours` con la firma de la tarjeta 07. Si al empezar todavía no
  existe, **no lo implementes**: entrega la parte de CSV y deja el resumen pendiente,
  anotándolo en el informe.

## Entrega (la completa el trabajador)

- SHA final:
- Archivos tocados:
- Comandos ejecutados y resultado:
- Riesgos, dudas y decisiones pendientes:
