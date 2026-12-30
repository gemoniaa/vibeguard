import js from '@eslint/js';
import ts from 'typescript-eslint';
import hooks from 'eslint-plugin-react-hooks';
import a11y from 'eslint-plugin-jsx-a11y';
export default ts.config(js.configs.recommended, ...ts.configs.recommended, a11y.flatConfigs.recommended, {
  plugins: { 'react-hooks': hooks },
  rules: { 'react-hooks/rules-of-hooks': 'error', 'react-hooks/exhaustive-deps': 'warn',
    'jsx-a11y/label-has-associated-control': ['error', { depth: 3 }],
    // Scrollable code blocks must be keyboard focusable.
    'jsx-a11y/no-noninteractive-tabindex': ['error', { tags: ['pre'] }] },
});
