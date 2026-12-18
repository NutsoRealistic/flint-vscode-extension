import * as assert from 'assert';
import * as fs from 'fs';
import * as path from 'path';

import { encodeJsonString } from '../../../viewEditor/viewJsonString';
import { applyItemEdit, listAllItems, parseViewJson } from '../../../viewEditor/ViewScriptExtractor';

// __dirname = out/src/test/suite/viewEditor -> 5 niveaux pour revenir à la racine
const FIXTURE = path.resolve(__dirname, '../../../../../src/test/fixtures/view.json');

suite('ViewScriptExtractor', () => {
    const text = fs.readFileSync(FIXTURE, 'utf8');
    const parsed = parseViewJson(text);

    test('encodeJsonString reproduit le format Ignition', () => {
        const value = 'it\'s <a> & b=1\n\t"q" \\n';
        assert.strictEqual(
            encodeJsonString(value),
            '"it\\u0027s \\u003ca\\u003e \\u0026 b\\u003d1\\n\\t\\"q\\" \\\\n"'
        );
    });

    test('le fichier est analysé sans erreur', () => {
        assert.deepStrictEqual(parsed.errors, []);
        assert.strictEqual(parsed.root?.name, 'root');
    });

    test('éléments de niveau vue : 6 scripts Python + 6 expressions', () => {
        // Comptage manuel sur l'exemple fourni : à ajuster si le fichier change
        assert.strictEqual(parsed.viewItems.length, 12);
        assert.strictEqual(parsed.viewItems.filter(item => item.language === 'expression').length, 6);
    });

    test('messageHandler et onClick de composant sont trouvés', () => {
        const items = listAllItems(parsed);
        assert.ok(items.some(item => item.kind === 'message-handler' && item.label === 'refreshRecipeVersions'));
        assert.ok(items.some(item => item.kind === 'event-script'));
    });

    test('aller-retour exact : chaque littéral relu puis ré-encodé est identique au fichier', () => {
        for (const item of listAllItems(parsed)) {
            assert.strictEqual(text.substr(item.offset, item.length), encodeJsonString(item.value), item.id);
        }
    });

    test('applyItemEdit ne modifie que la valeur ciblée', () => {
        const target = listAllItems(parsed).find(item => item.kind === 'message-handler');
        assert.ok(target);

        const newValue = '\tprint("$& <ok> \'x\'")\n';
        const patched = applyItemEdit(text, target.jsonPath, newValue);
        const reparsed = listAllItems(parseViewJson(patched));

        assert.strictEqual(reparsed.find(item => item.id === target.id)?.value, newValue);
        assert.strictEqual(reparsed.length, listAllItems(parsed).length);
        assert.strictEqual(patched.length - text.length, encodeJsonString(newValue).length - target.length);
    });
});
