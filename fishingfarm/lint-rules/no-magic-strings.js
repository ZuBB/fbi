const MESSAGE_METHODS = new Set([
  'debug',
  'error',
  'fatal',
  'info',
  'log',
  'trace',
  'warn',
]);

// Drill step helpers take a human-facing reason, like a log message.
const REASON_FUNCTIONS = new Set(['command', 'wait', 'fail', 'failure']);

const parentOf = (node, ancestors) => node.parent ?? ancestors.at(-1);

const isNonComputedPropertyKey = (node, ancestors) => {
  const parent = parentOf(node, ancestors);
  return (
    (parent?.type === 'Property' ||
      parent?.type === 'MethodDefinition' ||
      parent?.type === 'PropertyDefinition') &&
    parent.key === node &&
    !parent.computed
  );
};

const isModuleSpecifier = (node, ancestors) => {
  const parent = parentOf(node, ancestors);
  return (
    (parent?.type === 'ImportDeclaration' ||
      parent?.type === 'ExportNamedDeclaration' ||
      parent?.type === 'ExportAllDeclaration') &&
    parent.source === node
  );
};

const isDirective = (node, ancestors) => {
  const parent = parentOf(node, ancestors);
  return (
    parent?.type === 'ExpressionStatement' &&
    typeof parent.directive === 'string'
  );
};

const isTypeLiteral = (node, ancestors) =>
  parentOf(node, ancestors)?.type === 'TSLiteralType';

const isConstDataDefinition = (node, ancestors) => {
  const declaratorIndex = ancestors.findLastIndex(
    (ancestor) => ancestor.type === 'VariableDeclarator',
  );
  if (declaratorIndex < 1) return false;
  const declarator = ancestors[declaratorIndex];
  const declaration = ancestors[declaratorIndex - 1];
  const pathToLiteral = ancestors.slice(declaratorIndex + 1);
  return (
    declaration?.type === 'VariableDeclaration' &&
    declaration.kind === 'const' &&
    !pathToLiteral.some((item) =>
      [
        'ArrowFunctionExpression',
        'FunctionExpression',
        'FunctionDeclaration',
      ].includes(item.type),
    )
  );
};

const isMessageText = (_node, ancestors) =>
  ancestors.some((ancestor) => {
    if (
      ancestor.type === 'NewExpression' &&
      ancestor.callee.type === 'Identifier' &&
      ancestor.callee.name.endsWith('Error')
    ) {
      return true;
    }
    if (ancestor.type !== 'CallExpression') return false;
    const callee = ancestor.callee;
    if (callee.type === 'Identifier' && REASON_FUNCTIONS.has(callee.name)) {
      return true;
    }
    return (
      callee.type === 'MemberExpression' &&
      !callee.computed &&
      callee.property.type === 'Identifier' &&
      MESSAGE_METHODS.has(callee.property.name)
    );
  });

const isEnumValue = (node, ancestors) =>
  parentOf(node, ancestors)?.type === 'TSEnumMember';

const isTypeofValue = (node, ancestors) => {
  const parent = parentOf(node, ancestors);
  return (
    parent?.type === 'BinaryExpression' &&
    ((parent.left?.type === 'UnaryExpression' &&
      parent.left.operator === 'typeof') ||
      (parent.right?.type === 'UnaryExpression' &&
        parent.right.operator === 'typeof'))
  );
};

const isTaggedTemplate = (node, ancestors) =>
  parentOf(node, ancestors)?.type === 'TaggedTemplateExpression';

const isAllowed = (node, ancestors) =>
  node.value === '' ||
  isNonComputedPropertyKey(node, ancestors) ||
  isModuleSpecifier(node, ancestors) ||
  isDirective(node, ancestors) ||
  isTypeLiteral(node, ancestors) ||
  isConstDataDefinition(node, ancestors) ||
  isEnumValue(node, ancestors) ||
  isTypeofValue(node, ancestors) ||
  isTaggedTemplate(node, ancestors) ||
  isMessageText(node, ancestors);

const rule = {
  meta: {
    type: 'suggestion',
    docs: {
      description:
        'Require semantic runtime string literals to use named constants.',
    },
    messages: {
      magicString: 'No magic string: {{value}}. Use a named constant instead.',
    },
    schema: [],
  },
  create(context) {
    const sourceCode = context.sourceCode ?? context.getSourceCode();
    const report = (node, value) => {
      const ancestors = sourceCode.getAncestors(node);
      if (isAllowed(node, ancestors)) return;
      context.report({
        node,
        messageId: 'magicString',
        data: { value: JSON.stringify(value) },
      });
    };

    return {
      Literal(node) {
        if (typeof node.value === 'string') report(node, node.value);
      },
      TemplateLiteral(node) {
        if (node.expressions.length !== 0) return;
        const value = node.quasis[0]?.value.cooked ?? node.quasis[0]?.value.raw;
        report(node, value);
      },
    };
  },
};

export default {
  meta: {
    name: 'local',
  },
  rules: {
    'no-magic-strings': rule,
  },
};
