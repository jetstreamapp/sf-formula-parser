import { FormulaError } from '../evaluator/errors.js';
import { Budget, MAX_ARGS, MAX_AST_NODES, MAX_AST_TEXT, MAX_TREE_DEPTH } from '../limits.js';
import type { ASTNode } from './ast.js';

/** Walk in pre-order. Only ancestors are active, so shared subtrees are visited once per occurrence. */
export function walkAST(node: ASTNode, visitor: (node: ASTNode) => void): void {
  const active = new Set<ASTNode>();
  const stack = [{ node, exit: false }];
  const nodes = new Budget(MAX_AST_NODES, 'Formula exceeds node limit');
  function enqueue(child: ASTNode): void {
    stack.push({ node: child, exit: false });
  }
  while (stack.length) {
    const { node: current, exit } = stack.pop()!;
    if (exit) {
      active.delete(current);
      continue;
    }
    if (active.has(current)) throw new FormulaError('Cyclic formula tree');
    if (active.size >= MAX_TREE_DEPTH) throw new FormulaError('Formula exceeds tree depth limit');
    nodes.charge();
    visitor(current);
    active.add(current);
    stack.push({ node: current, exit: true });
    switch (current.type) {
      case 'FunctionCall':
        if (current.args.length > MAX_ARGS) throw new FormulaError('Formula exceeds argument limit');
        for (let i = current.args.length - 1; i >= 0; i--) enqueue(current.args[i]!);
        break;
      case 'UnaryExpression':
        enqueue(current.operand);
        break;
      case 'BinaryExpression':
        enqueue(current.right);
        enqueue(current.left);
        break;
    }
  }
}

export function validateAST(node: ASTNode): void {
  // Bound input before quoting strings or joining field paths in the recursive converter.
  const text = new Budget(MAX_AST_TEXT, 'Formula exceeds AST text limit');
  walkAST(node, current => {
    switch (current.type) {
      case 'StringLiteral':
        text.charge(current.value.length);
        break;
      case 'FunctionCall':
        text.charge(current.name.length);
        break;
      case 'BinaryExpression':
      case 'UnaryExpression':
        text.charge(current.operator.length);
        break;
      case 'FieldReference':
        text.charge(current.parts.length);
        for (const part of current.parts) text.charge(part.length);
        break;
    }
  });
}
