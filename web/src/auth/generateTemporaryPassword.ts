const UPPER = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const LOWER = "abcdefghijkmnopqrstuvwxyz";
const DIGITS = "23456789";
const ALL = UPPER + LOWER + DIGITS;

/** Uniform random index in [0, max) without modulo bias. */
function randomIndex(max: number): number {
	const limit = Math.floor(0x100000000 / max) * max;
	const buf = new Uint32Array(1);
	do {
		crypto.getRandomValues(buf);
	} while (buf[0] >= limit);
	return buf[0] % max;
}

function pick(alphabet: string): string {
	return alphabet[randomIndex(alphabet.length)];
}

/** 12-character temporary password from an unambiguous alphabet (no 0/O/1/l/I), always holding
 * at least one uppercase letter, one lowercase letter and one digit. */
export function generateTemporaryPassword(length = 12): string {
	const chars = [pick(UPPER), pick(LOWER), pick(DIGITS)];
	while (chars.length < length) chars.push(pick(ALL));
	for (let i = chars.length - 1; i > 0; i--) {
		const j = randomIndex(i + 1);
		[chars[i], chars[j]] = [chars[j], chars[i]];
	}
	return chars.join("");
}
