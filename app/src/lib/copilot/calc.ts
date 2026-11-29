// Safe arithmetic for the copilot: numbers, + - * / %, parentheses, unary minus. No identifiers,
// no eval. The model must use this instead of doing arithmetic itself.

export function calculate(expr: string): number {
  if (expr.length > 300) throw new Error("Expression too long.");
  const s = expr.replace(/,/g, "").replace(/₹/g, "");
  let i = 0;
  const ws = () => { while (s[i] === " ") i++; };
  const num = (): number => {
    ws();
    if (s[i] === "(") { i++; const v = add(); ws(); if (s[i] !== ")") throw new Error("Missing )."); i++; return v; }
    if (s[i] === "-") { i++; return -num(); }
    if (s[i] === "+") { i++; return num(); }
    const m = /^\d+(\.\d+)?(e[+-]?\d+)?/i.exec(s.slice(i));
    if (!m) throw new Error(`Unexpected "${s.slice(i, i + 10)}" in expression.`);
    i += m[0].length;
    ws();
    if (s[i] === "%" && !/^\s*[\d(]/.test(s.slice(i + 1))) { i++; return Number(m[0]) / 100; } // 25% => 0.25
    return Number(m[0]);
  };
  const mul = (): number => {
    let v = num();
    for (;;) {
      ws();
      const op = s[i];
      if (op !== "*" && op !== "/" && op !== "%") return v;
      i++;
      const rhs = num();
      if ((op === "/" || op === "%") && rhs === 0) throw new Error("Division by zero.");
      v = op === "*" ? v * rhs : op === "/" ? v / rhs : v % rhs;
    }
  };
  const add = (): number => {
    let v = mul();
    for (;;) { ws(); const op = s[i]; if (op !== "+" && op !== "-") return v; i++; const rhs = mul(); v = op === "+" ? v + rhs : v - rhs; }
  };
  const v = add();
  ws();
  if (i !== s.length) throw new Error(`Unexpected "${s.slice(i, i + 10)}" in expression.`);
  if (!Number.isFinite(v)) throw new Error("Result is not a finite number.");
  return v;
}
