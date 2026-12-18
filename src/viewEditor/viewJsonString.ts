/**
 * @module ViewJsonString
 * @description Encode une chaîne comme le fait Ignition (Gson avec échappement HTML)
 * pour que la réécriture d'un script ne génère aucun diff parasite dans Git
 */

const HTML_SAFE_ESCAPES: Readonly<Record<string, string>> = {
    '<': '\\u003c',
    '>': '\\u003e',
    '&': '\\u0026',
    '=': '\\u003d',
    "'": '\\u0027',
    '\u2028': '\\u2028',
    '\u2029': '\\u2029'
};

/**
 * Retourne le littéral JSON (guillemets inclus) tel qu'Ignition l'écrit
 *
 * @param value - Texte réel du script ou de l'expression
 */
export function encodeJsonString(value: string): string {
    return JSON.stringify(value).replace(/[<>&='\u2028\u2029]/g, character => HTML_SAFE_ESCAPES[character]);
}
