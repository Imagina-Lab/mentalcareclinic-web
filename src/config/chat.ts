/**
 * Bandera del chat informativo de Inicio.
 * Apagada por defecto: solo `PUBLIC_CHAT_ENABLED=1` la enciende en el build.
 * Backend puede importar esta función sin cambiar el contrato.
 */
export function chatActivoEnBuild(): boolean {
  const desdeProceso = process.env.PUBLIC_CHAT_ENABLED;
  if (typeof desdeProceso === "string" && desdeProceso.trim()) {
    return desdeProceso.trim() === "1";
  }
  return (import.meta.env.PUBLIC_CHAT_ENABLED ?? "").trim() === "1";
}
