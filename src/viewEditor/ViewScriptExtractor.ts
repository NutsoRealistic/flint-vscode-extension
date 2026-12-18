/**
 * @module ViewScriptExtractor
 * @description Extrait d'un view.json l'arbre des composants avec leurs scripts et expressions,
 * et réécrit une valeur par son chemin JSON (sans dépendance à l'API VS Code)
 */

import { findNodeAtLocation, parseTree, printParseErrorCode, type Node, type ParseError } from 'jsonc-parser';

import { encodeJsonString } from './viewJsonString';
import type { ItemContext, ItemKind, JsonPath, ParsedView, ViewComponent, ViewItem } from './viewModel';

interface ItemInit {
    readonly kind: ItemKind;
    readonly label: string;
    readonly context: ItemContext;
}

const EXPRESSION_KINDS: ReadonlySet<ItemKind> = new Set(['binding-expression', 'transform-expression']);

const SCRIPT_SECTIONS = [
    ['customMethods', 'custom-method'],
    ['messageHandlers', 'message-handler'],
    ['extensionFunctions', 'extension-function']
] as const;

// ============================================================================
// HELPERS D'ACCÈS À L'ARBRE JSON
// ============================================================================

function getProperty(node: Node | undefined, key: string): Node | undefined {
    if (node?.type !== 'object') {
        return undefined;
    }
    return node.children?.find(property => property.children?.[0]?.value === key)?.children?.[1];
}

function getEntries(node: Node | undefined): [string, Node][] {
    if (node?.type !== 'object') {
        return [];
    }
    const entries: [string, Node][] = [];
    for (const property of node.children ?? []) {
        const [keyNode, valueNode] = property.children ?? [];
        if (keyNode && valueNode) {
            entries.push([String(keyNode.value), valueNode]);
        }
    }
    return entries;
}

function getElements(node: Node | undefined): Node[] {
    return node?.type === 'array' ? (node.children ?? []) : [];
}

function getString(node: Node | undefined, key: string): string | undefined {
    const value = getProperty(node, key);
    return value?.type === 'string' ? (value.value as string) : undefined;
}

function pushItem(items: ViewItem[], node: Node | undefined, jsonPath: JsonPath, init: ItemInit): void {
    // On ignore les valeurs null ou absentes : il n'y a rien à éditer
    if (node?.type !== 'string') {
        return;
    }
    items.push({
        ...init,
        id: jsonPath.join('/'),
        language: EXPRESSION_KINDS.has(init.kind) ? 'expression' : 'python',
        jsonPath,
        value: node.value as string,
        offset: node.offset,
        length: node.length
    });
}

// ============================================================================
// COLLECTE PAR TYPE D'EMPLACEMENT
// ============================================================================

/** propConfig : bindings expr, transforms script/expression et onChange */
function collectPropConfig(owner: Node | undefined, ownerPath: JsonPath, items: ViewItem[]): void {
    for (const [property, entry] of getEntries(getProperty(owner, 'propConfig'))) {
        const entryPath = [...ownerPath, 'propConfig', property];
        const binding = getProperty(entry, 'binding');
        const context: ItemContext = { property };

        if (getString(binding, 'type') === 'expr') {
            pushItem(
                items,
                getProperty(getProperty(binding, 'config'), 'expression'),
                [...entryPath, 'binding', 'config', 'expression'],
                { kind: 'binding-expression', label: `${property} · expression`, context }
            );
        }

        getElements(getProperty(binding, 'transforms')).forEach((transform, index) => {
            const transformPath = [...entryPath, 'binding', 'transforms', index];
            const label = `${property} · transform ${index + 1}`;
            switch (getString(transform, 'type')) {
                case 'script':
                    pushItem(items, getProperty(transform, 'code'), [...transformPath, 'code'], {
                        kind: 'transform-script',
                        label,
                        context
                    });
                    break;
                case 'expression':
                    pushItem(items, getProperty(transform, 'expression'), [...transformPath, 'expression'], {
                        kind: 'transform-expression',
                        label,
                        context
                    });
                    break;
                default:
                    break;
            }
        });

        pushItem(items, getProperty(getProperty(entry, 'onChange'), 'script'), [...entryPath, 'onChange', 'script'], {
            kind: 'property-change',
            label: `${property} · onChange`,
            context
        });
    }
}

/** events.<domaine>.<évènement>.config.script (uniquement les évènements de type script) */
function collectEvents(owner: Node | undefined, ownerPath: JsonPath, items: ViewItem[]): void {
    for (const [eventDomain, domainNode] of getEntries(getProperty(owner, 'events'))) {
        for (const [eventName, eventNode] of getEntries(domainNode)) {
            const eventType = getString(eventNode, 'type');
            if (eventType !== undefined && eventType !== 'script') {
                continue;
            }
            pushItem(
                items,
                getProperty(getProperty(eventNode, 'config'), 'script'),
                [...ownerPath, 'events', eventDomain, eventName, 'config', 'script'],
                { kind: 'event-script', label: eventName, context: { eventDomain, eventName } }
            );
        }
    }
}

/** scripts.customMethods / messageHandlers / extensionFunctions */
function collectScripts(owner: Node | undefined, ownerPath: JsonPath, items: ViewItem[]): void {
    const scripts = getProperty(owner, 'scripts');
    for (const [section, kind] of SCRIPT_SECTIONS) {
        getElements(getProperty(scripts, section)).forEach((element, index) => {
            const context: ItemContext = {
                name: getString(element, 'name'),
                messageType: getString(element, 'messageType'),
                params: getElements(getProperty(element, 'params')).map(param => String(param.value))
            };
            pushItem(items, getProperty(element, 'script'), [...ownerPath, 'scripts', section, index, 'script'], {
                kind,
                label: context.name ?? context.messageType ?? `${section}[${index}]`,
                context
            });
        });
    }
}

function walkComponent(node: Node, jsonPath: JsonPath): ViewComponent {
    const items: ViewItem[] = [];
    collectPropConfig(node, jsonPath, items);
    collectEvents(node, jsonPath, items);
    collectScripts(node, jsonPath, items);

    return {
        name: getString(getProperty(node, 'meta'), 'name') ?? '(sans nom)',
        type: getString(node, 'type') ?? 'unknown',
        jsonPath,
        items,
        children: getElements(getProperty(node, 'children')).map((child, index) =>
            walkComponent(child, [...jsonPath, 'children', index])
        )
    };
}

// ============================================================================
// API PUBLIQUE
// ============================================================================

/**
 * Analyse le contenu d'un view.json
 * Ne lève jamais d'exception : les erreurs de syntaxe sont renvoyées dans `errors`
 */
export function parseViewJson(text: string): ParsedView {
    const parseErrors: ParseError[] = [];
    const tree = parseTree(text, parseErrors);

    if (!tree || tree.type !== 'object' || parseErrors.length > 0) {
        const errors = parseErrors.map(error => `${printParseErrorCode(error.error)} (offset ${error.offset})`);
        return { viewItems: [], errors: errors.length > 0 ? errors : ['view.json invalide : objet attendu'] };
    }

    const viewItems: ViewItem[] = [];
    collectPropConfig(tree, [], viewItems);

    return { viewItems, root: walkComponent(getProperty(tree, 'root') ?? tree, ['root']), errors: [] };
}

/** Aplatit le modèle : utile pour la recherche, le linter ou les tests */
export function listAllItems(view: ParsedView): ViewItem[] {
    const items = [...view.viewItems];
    const visit = (component: ViewComponent): void => {
        items.push(...component.items);
        component.children.forEach(visit);
    };
    if (view.root) {
        visit(view.root);
    }
    return items;
}

/**
 * Remplace la valeur située à `jsonPath` et retourne le nouveau texte du fichier
 * Seul le littéral concerné est modifié : le reste du fichier reste identique à l'octet près
 *
 * @throws Error si le chemin n'existe plus ou ne désigne plus une chaîne
 */
export function applyItemEdit(text: string, jsonPath: JsonPath, newValue: string): string {
    const tree = parseTree(text);
    const target = tree ? findNodeAtLocation(tree, [...jsonPath]) : undefined;

    if (target?.type !== 'string') {
        throw new Error(`Emplacement introuvable ou invalide : ${jsonPath.join('/')}`);
    }

    // Découpage par offsets : pas de String.replace, donc aucun souci avec $&, $1, etc.
    return text.slice(0, target.offset) + encodeJsonString(newValue) + text.slice(target.offset + target.length);
}
