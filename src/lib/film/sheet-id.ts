/**
 * A sheet's ID as the sheet maker and «🧬 نسخة من العنصر» write it: «CHR-01», and also «CHR-01-V2», «CHR-01A», «PRP-100».
 * It goes into a storage path, so only capitals, digits, «-» and «_», with at least one digit («STYLE-TEST» and «?» are
 * not sheets).
 */
const SHEET_ID = /^[A-Z]{2,6}-(?=[A-Z0-9_-]*\d)[A-Z0-9][A-Z0-9_-]{0,30}$/;

export const isSheetId = (id: unknown): id is string => typeof id === "string" && SHEET_ID.test(id);
