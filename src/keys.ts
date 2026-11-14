/** Normalises remote keys. webOS Back is keyCode 461; Escape/Backspace stand in on desktop. */
export function isBack(e: KeyboardEvent): boolean {
  return e.keyCode === 461 || e.key === "GoBack" || e.key === "Escape" || e.key === "Backspace";
}
export const isOk = (e: KeyboardEvent) => e.key === "Enter" || e.keyCode === 13;
