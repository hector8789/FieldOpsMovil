import {
  type FragmentDefinitionNode,
  GraphQLError,
  Kind,
  type SelectionSetNode,
  type ValidationContext,
  type ValidationRule,
} from "graphql";

/** Rechaza consultas con más niveles de campos que `max`. La introspección no cuenta. */
export const depthLimit =
  (max: number): ValidationRule =>
  (context: ValidationContext) => {
    const depths = new Map<FragmentDefinitionNode, number>();

    const depthOf = (selectionSet: SelectionSetNode | undefined, path: ReadonlySet<string>): number => {
      let deepest = 0;
      for (const node of selectionSet?.selections ?? []) {
        if (node.kind === Kind.FIELD) {
          if (!node.name.value.startsWith("__")) {
            deepest = Math.max(deepest, 1 + depthOf(node.selectionSet, path));
          }
        } else if (node.kind === Kind.INLINE_FRAGMENT) {
          deepest = Math.max(deepest, depthOf(node.selectionSet, path));
        } else {
          const name = node.name.value;
          const fragment = context.getFragment(name);
          // Los ciclos los reporta la regla estándar NoFragmentCycles.
          if (!fragment || path.has(name)) continue;
          const depth = depths.get(fragment) ?? depthOf(fragment.selectionSet, new Set([...path, name]));
          depths.set(fragment, depth);
          deepest = Math.max(deepest, depth);
        }
      }
      return deepest;
    };

    return {
      OperationDefinition(node) {
        const depth = depthOf(node.selectionSet, new Set());
        if (depth > max) {
          context.reportError(
            new GraphQLError(`La consulta tiene ${depth} niveles y el máximo es ${max}.`, { nodes: [node] }),
          );
        }
      },
    };
  };
