# 09 · Reportes y exportación CSV

- Estado: integrada y verificada en `integration/ola-o4` (local; sin publicar)
- Fase: paralela (O4)
- Ejecutor: free (OpenCode gratuito)
- Depende de: 07, 08
- Rama: feat/09-reportes
- SHA base: 486c844
- Asignada a: lc-09 (worker, modelo gratuito), pane `lc-09-reportes`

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

## Límites, CSV seguro y hora local (decisiones del coordinador, tanda 2)

1. **Nunca un reporte parcial.** Los caps del motor (1.000 marcas y 500 turnos por
   persona, definidos en `routes/api/hours/_hours.ts`) se detectan de verdad: los loaders
   de reportes piden `cap+1` y si ese registro aparece se corta toda la respuesta con
   **HTTP 409 `CONFLICT`** (código ya existente en `fail()`; no se tocó `shared/auth`)
   antes de llamar al motor. No se asume que `length == cap` significa truncado. El CSV
   de marcas usa 10.000 (`MAX_REPORT_MARKS`) con la misma detección de `cap+1`. No hay
   máximo arbitrario de días; el mensaje pide acotar el rango o filtrar por persona.
2. **CSV neutralizado para Excel/Sheets.** Texto no confiable que empieza con `=`, `+`,
   `-`, `@`, tab o CR lleva una comilla simple delante (`'=SUM(...)`) para que no se
   ejecute como fórmula; el prefijo respeta el entrecomillado cuando el campo trae
   coma/comilla/separador. Las columnas numéricas y de fechas (empiezan por dígito) no
   se convierten en texto.
3. **Cierre DST correcto en la pantalla.** `ReportsScreen.tsx` no suma 86_400_000 al día
   final: usa `venueDayEndMs` (`shared/shifts/timezone.ts`), que busca el primer
   instante con rótulo del día siguiente en la zona de la sede y resta 1 ms. Cubre el
   23:59:59.999 local completo también en el sábado de 25 horas (2026-04-04) y no corta
   la noche del sábado cuando la medianoche del domingo no existe (salto del
   2026-09-06). Helper `venueDayStartMs` para el borde izquierdo del rango.
4. **Playwright local autorizado** con datos del seed y capturas en `.tmp`: flujo
   escritorio + móvil, descarga de los dos CSV y auditoría de consola.

## Criterios de aceptación

- [x] El resumen respeta el aislamiento por sede y el permiso del rol.
- [x] Las cifras del resumen coinciden con las del motor de la tarjeta 07 (mismo dato, misma
      función).
- [x] El CSV se abre en Excel con acentos correctos (BOM byte a byte `EF BB BF`) y separador
      `;`. (Excel real no se abrió; se verificaron bytes, cabeceras y estructura.)
- [x] El CSV contiene solo datos de la sede de la sesión.
- [x] La exportación respeta los mismos filtros que la pantalla.
- [x] Pantalla legible en móvil y escritorio: capturas en `.tmp/capturas/` con Playwright;
      el scroll horizontal de la tabla es interno al panel (`reports-table-wrap`), sin
      overflow de página. Rótulo "Trabajadas" ya no parte entre letras (override local de
      `reports-totals`).
- [x] `vp check`, `vp test` y `vp build` en verde.
- [x] Exceder un cap interno corta con 409 `CONFLICT` y mensaje claro (resumen por
      marcas, por turnos, y CSV por sede), con tests.
- [x] Texto de riesgo CSV neutralizado y columnas numéricas intactas (tests).
- [x] El rango del filtro cierra con la medianoche del día siguiente en la zona de la sede,
      con test DST para 2026-04-04 y 2026-09-05 America/Santiago.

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

- **Revisión B0 (2026-10-24): staffId propio acota el resumen a una fila.** SHA: `fbb1ad3`.
  - Problema: en `GET /api/reports/summary` el filtro se evaluaba con
    `query.staffId !== context.staffId`, así que pedir el `staffId` de la propia sesión
    (supervisor/admin con `report:read:venue` seleccionándose a sí mismo) no filtraba nada y
    devolvía el roster completo de la sede.
  - Corrección (`routes/api/reports/summary.ts`, sin `shared/auth/**`): si el `staffId`
    coincide con el de la sesión se filtra igual que el de otra persona. Es seguro sin
    consulta extra porque `requireVenue` ya devuelve el `staffId` de una membresía activa
    (`shared/auth/session.ts:41-55`), y `listReportStaff` lista con esas mismas condiciones,
    así que el filtro cae exactamente en una fila del roster. Pedir el `staffId` de otro sigue
    exigiendo `report:read:venue` y 404 si no pertenece a la sede; `report:read:self` no
    cambia (el propio seguía funcionando y el ajeno sigue 403).
  - Tests (`tests/api/reports.http.mjs`, ámbito del review que también cubre otros filtros):
    1. supervisor de Centro con su propio `staffId` → exactamente 1 fila
       (`EMP-002`, 0 min trabajados, 1 anomalía del fixture de la nota), `byDay` vacío y sin
       filas de nadie más;
    2. admin de Norte con su propio `staffId` → exactamente 1 fila (`EMP-001`, totales en
       cero), sin la trabajadora de Norte ni el personal de límites en `byStaff`;
    3. el caso sin filtro sigue devolviendo el roster completo y el filtro por otra persona
       de la sede sigue acotando 1 fila con sus totales (1020 min del seed).
       Los casos previos (trabajador con `report:read:self` pidiendo su persona, supervisor
       filtrando al trabajador) siguen en la suite sin cambios.
  - Resultados: `vp check` verde (143 ficheros, sin avisos de lint/tipos); `vp test`
    183/183 (24 ficheros); suite HTTP **30/30** (`node --test tests/api/reports.http.mjs`,
    27 previos + 3 nuevos) tras `void db seed --yes`, servidor `vp dev --port 5109
    --strictPort` fuera del candado y tests bajo `flock ~/.cache/herdr/pesado.lock`.
    Al terminar, servidor cerrado por PID y puerto 5109 libre.
  - Nota de operación: `kill` del wrapper de `vp dev` puede dejar vivo al hijo que escucha
    (workerd `MainThread`); verificar el puerto con `ss -ltnp` y matar al listener por su PID
    exacto. El helper `.tmp/run-suite.sh` sumaba dos `000` al fallar curl (concatenaba el
    `http_code` con el fallback) y quedaba ciego al servidor; corregido en `.tmp/` (no
    versionado).
  - No tocado en este arreglo: `shared/auth/**`, `shared/hours/**`, `shared/reports/**`,
    `playwright.config.ts`, `db/**`, CI y lockfile (la modificación preexistente de
    `hasInstallScript` sigue fuera del commit). Sin push ni merge.
- **Tanda 2 (2026-10-23): límites con 409 CONFLICT, CSV neutralizado, hora local del rango y
  Playwright.** SHA final: `6359412` (tanda de límites/CSV/DST/Playwright) y `844044c`
  (corrección de alcance: 409 CONFLICT y restauración de `shared/auth` y
  `playwright.config.ts`).
  - Modelo usado: `opencode/glm-5.3-flash-free` al inicio; el 2026-10-23, tras un aviso de
    límite diario, se cambió en la misma sesión a `opencode/beam-free` (selector
    `ctrl+x m`), sin perder contexto ni trabajo sin entregar.
  - Archivos de la tanda 2:
    - Nuevos: `tests/venue-day-end.test.ts` (3 casos DST), `tests/e2e/reports-flow.spec.ts`
      (flujo de reportes movil + escritorio).
    - Editados: `routes/api/reports/_reports.ts` (loaders `cap+1` y 409 CONFLICT en
      `computePersonBlock`), `routes/api/reports/export.csv.ts` (409 CONFLICT del CSV de
      marcas), `shared/reports/csv.ts` + `shared/reports/csv.test.ts` (neutralización de
      fórmulas y sus tests), `shared/shifts/timezone.ts`
      (`venueDayStartMs`/`venueDayEndMs` exactas con DST),
      `src/features/reports/ReportsScreen.tsx` (rango con el par de helpers y
      `shiftDayKey` para el rango sugerido), `src/features/reports/styles/reports.css`
      (rótulo de totales sin partir palabra), `src/lib/api.ts` (sin fallback nuevo; el
      409 muestra el mensaje del servidor), `tests/api/reports.http.mjs` (fixtures de
      límites y 5 casos nuevos).
    - Sigue sin tocar: `shared/auth/**` (no se modificó; el corte usa el 409 CONFLICT
      ya existente), `shared/hours/calc.ts` (motor de la tarjeta 07), `playwright.config.ts`
      (restaurado exactamente a la base `486c844`; las pruebas de esta tarjeta corren con
      un config temporal ignorado en `.tmp/`), `db/schema.ts`, lockfile (modificación
      preexistente de `hasInstallScript` fuera del commit), CI.
  - Comandos y resultados (todo el trabajo pesado bajo `flock ~/.cache/herdr/pesado.lock`,
    servidores del puerto 5109 **fuera del candado** y cerrados por PID con `ss`):
    - `vp check` → verde: 143 ficheros con formato correcto, 0 avisos de lint/tipos
      (179 tras incluir los tests nuevos; la última corrida conformó formato).
    - `vp test` → **183/183** (24 ficheros).
    - `vp build` → generado: PWA con 10 entradas de precache (867 KiB).
    - Suite HTTP tras **re-seed en cada corrida**: `vp env exec -- npx void db seed --yes`
      → servidor `vp dev --port 5109 --strictPort` → `node --test tests/api/reports.http.mjs`
      bajo candado → **27/27 pass** (10 describe; 5 casos nuevos de límites).
      El primer arranque destapó errs del fixture (`insertAccount` con 7 parámetros
      contra 6 placeholders) corregidos tras rollback de la transacción.
    - Playwright (re-seed antes): `npx playwright test` con config temporal en
      `.tmp/playwright-5109.config.ts` (ignorado por Git) → flujo del trabajador 12/12;
      el flujo de reportes falló 2/2 la primera vez porque la aserción de anomalías
      suponía el fixture de la suite (con el seed puro hay 0 anomalías): corregida a
      dato del seed, y re-corrida el spec → **2/2 pass** con capturas nuevas, descargas
      de los dos CSV con nombre esperado y BOM verificado byte a byte en una copia
      guardada en `.tmp/descargas/`, y sin `pageerror`/`console.error` (se descuenta el
      401 del arranque sin sesión: la PWA pregunta su estado antes de entrar).
      Evidencia: `.tmp/capturas/reports-movil.png`,
      `.tmp/capturas/reports-escritorio.png`.
  - Decisiones y verificaciones de la tanda 2:
    - **`venueDayStartMs`/`venueDayEndMs`**: el rango de un día es
      [primer instante rotulado día, primer instante rotulado día siguiente − 1 ms]. La
      medianoche estimada de dos pasadas aterriza una hora atrás cuando la medianoche
      consultada no existe (America/Santiago salta justo a medianoche el 2026-09-06:
      los rótulos 00:00–00:59:59.999 del domingo no existen), así que el helper busca
      el primer rótulo del día avanzando por horas y retrocede por segundos. Con la
      sonda Intl se fijaron los cambios de reloj reales del tzdata: otoño el
      2026-04-05 a las 00:00 (sábado 04 con 25 h) y verano el 2026-09-06 a medianoche
      (domingo con 23 h). Tests: día normal, día de 25 h y noche del salto.
    - **Caps reales `cap+1`**: `listPersonMarksCapped`/`listPersonShiftsCapped` sobre
      `marks`/`shifts` con `limit(cap+1)`; si delatan truncado, `fail(409, "CONFLICT", …)`
      antes de tocar el motor. El CSV pide 10.001 y la ruta corta. Persona acotada sigue 200. Sin cambios en `shared/auth` (el 409 ya existía en `fail()`).
    - **Neutralización**: `FORMULA_RE` (`=`, `+`, `-`, `@`, tab, CR al inicio) inserta
      el prefijo antes del entrecomillado, que sigue aplicando cuando toca. Tests:
      `=HYPERLINK(…)`, `=cmd|'…`, `+2+SUM(A1)`, `-2+5`, `@SUM(A1)`, tab, CR;
      `510`, `0`, fechas sin tocar.
    - **Fixtures de límites en Norte** (no contaminan Centro): `OVL_MARKS`
      (`test-staff-ovl-marks-reportes`, EMP-REPORTES-001, 10.001 marcas en pares
      entrada/salida de 1 s de 0 minutos: sin anomalías ni minutos que cambien
      otras pruebas) y `OVL_SHIFTS` (EMP-REPORTES-002, 501 turnos). Sin credencial de
      sesión; inserts en una transacción con `ON CONFLICT` idempotente. Con el fixture,
      Norte tiene 10.002 marcas en la semana (10.001 + `test-mark-norte`): el CSV de
      la sede entera corta 409 y la persona `EMP-004` acotada sigue 200.
- SHA final (tanda 1): `e2257cc` en `feat/09-reportes` (base `486c844`; feature `3276ffb`,
  entrega inicial `c0a3da3`, suite HTTP `e2257cc`, docs `f2ebfa9`). Sin push ni merge.
- Archivos tocados (tanda 1):
  - Nuevos: `shared/reports/contracts.ts`, `shared/reports/summary.ts`,
    `shared/reports/csv.ts`, `shared/reports/summary.test.ts`,
    `shared/reports/csv.test.ts`, `shared/validation/reports.ts`,
    `routes/api/reports/_reports.ts`, `routes/api/reports/summary.ts`,
    `routes/api/reports/export.csv.ts`, `src/features/reports/ReportsScreen.tsx`,
    `src/features/reports/styles/reports.css`, `tests/api/reports.http.mjs`.
  - Editados: `src/app/AppShell.tsx` (nav «Reportes» con permiso
    `report:read:venue`), `src/lib/api.ts` (`getReportSummary`, `reportCsvUrl`,
    rutas y tipos compartidos en `ApiPath`).
  - No tocados: `shared/hours/calc.ts`, `db/schema.ts`, lockfile (queda una
    modificación preexistente de `hasInstallScript` fuera del commit), CI.
- Comandos y resultados (tanda 1):
  - `vp check` → verde: 177 archivos con formato correcto, 141 sin avisos de
    lint ni tipos.
  - `vp test` → **177/177** (23 ficheros), incluidos los 21 casos nuevos de
    `summary.test.ts` (7) y `csv.test.ts` (14).
  - `vp build` → generado, PWA con 10 entradas de precache (867 KiB).
  - **Suite HTTP ejecutada y en verde** (autorizado por el coordinador):
    `void db seed --yes` → `void prepare` → `vp dev --port 5109 --strictPort`
    (fuera del candado) → `node --test tests/api/reports.http.mjs` bajo
    `flock ~/.cache/herdr/pesado.lock` → **23/23 pass, exit 0**. Servidor cerrado
    por PID y puerto 5109 libre al terminar.
- Riesgos, dudas y decisiones pendientes:
  - **Suite HTTP en verde y por qué falló antes**: el primer diagnóstico del
    coordinador era correcto: `response.text()` quita el BOM por especificación
    de fetch, así que la suite verificaba una cosa que el cliente de la prueba
    descartaba. El check byte a byte (`EF BB BF` sobre el `arrayBuffer`, helper
    `assertUtf8Bom`) quedó en los tests primarios de cada `kind`; `csvLines`
    compara contenido sobre el texto ya decodificado. El producto no cambió:
    sigue emitiendo el BOM (verificado con bytes crudos). Las corridas que
    siguen destaparon dos cosas más del test, no del producto: la opción del
    `TextDecoder` para conservar el BOM se escribe `ignoreBOM` (BOM en
    mayúsculas), y había un off-by-one en el conteo de filas del CSV de horas
    (4 con encabezado, no 3). Ambos corregidos y suite en verde.
  - **en_behalf por deviceId**: el CSV usa el mismo criterio que el panel de
    supervisor (`createdByStaffId != null || deviceId == "behalf"`,
    `shared/supervisor/panel.ts`), no solo `createdByStaffId`; así una marca con
    deviceId `behalf` y sin autor sale «sí», igual que en el panel.
  - **Extras secuenciales en `byDay`**: el reparto de extras semanales entre días
    del CSV de horas es secuencial (los primeros días consumen primero el umbral
    semanal). Conserva el total semanal del motor (test de conservación), pero
    para un trabajador con jornadas desiguales el arqueo día a día puede quedar
    cargado a los primeros días; si se quiere otro reparto, el coordinador decide
    y solo toca `buildPersonDayRows`/tests (el motor no cambia).
  - **Anomalías CSV vs resumen**: el CSV de horas cuenta por día solo las
    anomalías que apuntan a un día del período (un día con anomalía y 0 minutos
    genera fila `…,0,0,0,1`; `FUERA_DE_PERIODO` no crea fila). En cambio
    `totals.anomalies` y `byStaff[].anomalies` cuentan todas las del motor,
    incluida `FUERA_DE_PERIODO`, igual que lo hace `/api/hours` y su panel
    (`summary.anomalies.length`), así que CSV y resumen pueden diferir en esa
    columna a propósito.
  - **Nota del seed con rara grafía** (`forgeté…`, `db/seed/shifts.ts:83`): se
    tomó tal cual y la suite espera esos bytes exactos; cambiar el seed altera
    también las suites 07/08, así que se dejó.
  - **Descarga desde la pantalla** (tanda 1 sin probar): quedó probada en la tanda 2
    con Playwright (descarga real de los dos CSV, nombre de archivo y BOM, móvil y
    escritorio).
  - **Neutralización aplica a cualquier texto no confiable**: una nota que empiece por
    `=`, `+`, `-`, `@`, tab o CR sale con el prefijo `'` en el CSV del producto
    (comportamiento buscado; en Excel se ve `'…`). Cualquier consumidor que compare el
    CSV con la base verá ese prefijo a propósito.
  - **`venueDayStartMs`/`venueDayEndMs` son exactas por rótulo local**, no por
    aritmética de ms: si otra pantalla suma 86_400_000 para cerrar un día, repite el
    bug DST que la tarjeta corrigió (usar el helper).
- Notas para el integrador: si vuelve a correr la suite, re-sembrar antes
  (`void db seed --yes`): crea fixtures (`test-mark-norte`, `test-mark-nota`,
  `test-user-sin-sede-reportes`, el personal de límites
  `test-staff-ovl-{marks,shifts}-reportes` con 10.001 marcas y 501 turnos en la Norte)
  y comparte base con las demás suites, que dejan datos. Los fixtures tienen
  `ON CONFLICT`: re-correr la suite sin re-seed es idempotente. Con los fixtures de
  límites, la exportación completa de la Norte responde 409 a propósito: para probar
  una descarga 200 de la sede entera hay que re-sembrar o acotar por persona. Playwright
  usa el puerto 5109 con `reuseExistingServer: true`: levantar el servidor fuera del
  candado si se corre bajo `flock` (un servidor que hereda el descriptor del candado lo
  deja tomado en toda la máquina). El mensaje de `e2257cc` quedó con dos garabatos de
  texto («arquero», «Fail the suite proper»): cosmético, no se reescribe historia
  por regla del proyecto.
