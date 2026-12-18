/**
 * @module ViewModel
 * @description Types du modèle d'une vue Perspective (composants + scripts/expressions éditables)
 */

export type JsonPath = readonly (string | number)[];

export type ItemLanguage = 'python' | 'expression';

export type ItemKind =
    | 'binding-expression'
    | 'transform-script'
    | 'transform-expression'
    | 'property-change'
    | 'event-script'
    | 'message-handler'
    | 'custom-method'
    | 'extension-function';

/** Informations du parent, utiles pour générer la signature de fonction Python */
export interface ItemContext {
    readonly property?: string;
    readonly eventDomain?: string;
    readonly eventName?: string;
    readonly name?: string;
    readonly messageType?: string;
    readonly params?: readonly string[];
}

export interface ViewItem {
    /** Identifiant stable (chemin JSON) */
    readonly id: string;
    readonly kind: ItemKind;
    readonly language: ItemLanguage;
    /** Libellé affiché dans l'arbre */
    readonly label: string;
    readonly context: ItemContext;
    /** Chemin JSON vers la valeur chaîne */
    readonly jsonPath: JsonPath;
    /** Valeur décodée (texte réel du script ou de l'expression) */
    readonly value: string;
    /** Position du littéral dans le fichier, guillemets compris */
    readonly offset: number;
    readonly length: number;
}

export interface ViewComponent {
    readonly name: string;
    readonly type: string;
    readonly jsonPath: JsonPath;
    readonly items: readonly ViewItem[];
    readonly children: readonly ViewComponent[];
}

export interface ParsedView {
    /** Éléments au niveau de la vue : propConfig de custom.* et params.* */
    readonly viewItems: readonly ViewItem[];
    readonly root?: ViewComponent;
    readonly errors: readonly string[];
}
