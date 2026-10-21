import { defineSeed } from "void/seed";
import { seedAuth } from "./seed/auth";
import { seedShiftsAndMarks } from "./seed/shifts";
import { seedVenues } from "./seed/venues";

// `void db seed` reinicia SOLO la base local antes de llamar este runner.
// Todos los datos son de ejemplo; ninguno corresponde a una persona real.
export default defineSeed<typeof import("./schema")>(async (context) => {
  if (context.dialect !== "sqlite") {
    throw new Error("Este seed de ejemplo solo admite D1 local.");
  }
  await seedVenues(context);
  await seedAuth(context);
  await seedShiftsAndMarks(context);
});
