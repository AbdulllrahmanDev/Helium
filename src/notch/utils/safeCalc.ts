/**
 * Safe recursive-descent math expression evaluator (no `eval` / `Function`).
 * Returns a formatted result string if `raw` is a valid math expression
 * containing at least one operator, or `null` otherwise.
 */
export function evaluateMath(raw: string): string | null {
	const cleaned = raw.trim().replace(/×/g, "*").replace(/÷/g, "/").replace(/−/g, "-");
	if (!cleaned || !/[+\-*/%^()]/.test(cleaned)) return null;
	// Require at least one binary/postfix operator or parentheses so "-5" alone isn't treated as a calculation.
	if (!/[+\-*/%^()]/.test(cleaned.replace(/^[+-]/, ""))) return null;
	if (!/^[0-9+\-*/%^().\s]+$/.test(cleaned)) return null;

	const tokens = tokenize(cleaned);
	if (!tokens || tokens.length === 0) return null;

	let pos = 0;

	const peek = () => tokens[pos];
	const consume = () => tokens[pos++];

	const parseExpr = (): number | null => {
		let left = parseTerm();
		if (left === null) return null;
		while (peek() === "+" || peek() === "-") {
			const op = consume();
			const right = parseTerm();
			if (right === null) return null;
			left = op === "+" ? left + right : left - right;
		}
		return left;
	};

	const parseTerm = (): number | null => {
		let left = parsePower();
		if (left === null) return null;
		while (peek() === "*" || peek() === "/" || peek() === "%") {
			const op = consume();
			const right = parsePower();
			if (right === null) return null;
			if (op === "*") left *= right;
			else if (op === "/") {
				if (right === 0) return null;
				left /= right;
			} else {
				if (right === 0) return null;
				left %= right;
			}
		}
		return left;
	};

	const parsePower = (): number | null => {
		const base = parseUnary();
		if (base === null) return null;
		if (peek() === "^") {
			consume();
			const exp = parsePower();
			if (exp === null) return null;
			return Math.pow(base, exp);
		}
		return base;
	};

	const parseUnary = (): number | null => {
		if (peek() === "-") {
			consume();
			const v = parseUnary();
			return v === null ? null : -v;
		}
		if (peek() === "+") {
			consume();
			return parseUnary();
		}
		return parsePrimary();
	};

	const parsePrimary = (): number | null => {
		const tok = peek();
		if (tok === undefined) return null;
		if (tok === "(") {
			consume();
			const inner = parseExpr();
			if (inner === null || peek() !== ")") return null;
			consume();
			return inner;
		}
		if (typeof tok === "number") {
			consume();
			return tok;
		}
		return null;
	};

	const result = parseExpr();
	if (result === null || pos !== tokens.length || !Number.isFinite(result)) {
		return null;
	}

	const rounded = Math.round(result * 1e10) / 1e10;
	return Number.isInteger(rounded) ? String(rounded) : String(rounded);
}

type Token = number | "+" | "-" | "*" | "/" | "%" | "^" | "(" | ")";

function tokenize(input: string): Token[] | null {
	const tokens: Token[] = [];
	let i = 0;
	while (i < input.length) {
		const ch = input[i];
		if (ch === " " || ch === "\t") {
			i++;
			continue;
		}
		if ((ch >= "0" && ch <= "9") || ch === ".") {
			let j = i;
			let dots = 0;
			while (j < input.length && ((input[j] >= "0" && input[j] <= "9") || input[j] === ".")) {
				if (input[j] === ".") dots++;
				j++;
			}
			if (dots > 1) return null;
			const num = Number(input.slice(i, j));
			if (!Number.isFinite(num)) return null;
			tokens.push(num);
			i = j;
			continue;
		}
		if (ch === "+" || ch === "-" || ch === "*" || ch === "/" || ch === "%" || ch === "^" || ch === "(" || ch === ")") {
			tokens.push(ch);
			i++;
			continue;
		}
		return null;
	}
	return tokens;
}
