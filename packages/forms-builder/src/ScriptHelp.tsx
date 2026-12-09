import type { ReactNode } from 'react';

/** What a script sets (Form.io's convention): value, show, valid, result or values. */
export type ScriptReturn = 'value' | 'show' | 'valid' | 'result' | 'values' | 'verdict' | 'none';

const RETURNS: Record<ScriptReturn, ReactNode> = {
  value: <>Assign <code>value</code> — the field's new value.</>,
  show: <>Assign <code>show</code> — <code>true</code> shows the field.</>,
  valid: <>Assign <code>valid</code> — <code>true</code>, or an error message string.</>,
  result: <>Assign <code>result</code> — <code>true</code> fires the rule.</>,
  values: <>Assign <code>values</code> — an array of <code>{'{ label, value }'}</code>.</>,
  verdict: <>Return (or set <code>result</code> to) <code>false</code> to stop the action, or a message to stop it and show the message.</>,
  none: <>Runs for its side effects; nothing is returned.</>,
};

/** Variables every script gets (Form.io's custom JavaScript context, plus ours). */
const VARS: Array<[string, string]> = [
  ['input', 'The value of this field (same as value while validating).'],
  ['value', 'This field’s current value; assign it in calculations.'],
  ['data', 'The whole submission data, all fields.'],
  ['row', 'The current row inside a Data Grid / Edit Grid / container; data at the top level.'],
  ['rowIndex', 'Index of the current row (rowIndexes for nested grids, parentRow for the outer row).'],
  ['component', 'This field’s JSON (after logic changes), e.g. component.label.'],
  ['instance', 'This field’s live object — the API below.'],
  ['form', 'The form JSON, plus the form API (getComponent, redraw, submit, everyComponent…).'],
  ['submission', 'The submission object: submission.data, submission.state.'],
  ['moment', 'moment.js for dates: moment(data.start).add(1, \'year\').'],
  ['_', 'Lodash: _.sumBy(data.rows, \'amount\'), _.get, _.round…'],
  ['utils / util', 'Form utilities: getComponent, interpolate, isEmpty, jsonLogic.apply.'],
  ['user, token', 'The signed-in user and auth token from the host app.'],
  ['options, config', 'Form options and app config passed by the host.'],
  ['mode', 'create, edit or view.'],
];

const API: Array<[string, string]> = [
  ['getValue() / setValue(v)', 'Read or write this field. Works later too, e.g. after a fetch: dependants recalculate.'],
  ['resetValue(), getValueAsString()', 'Back to empty; the value as display text.'],
  ['visible, disabled', 'Read, or set: instance.disabled = true. Also setVisible(b), setDisabled(b).'],
  ['setCustomValidity(msg)', 'Show your own error on the field; ’’ clears it.'],
  ['isValid(), errors', 'Run this field’s validation.'],
  ['pristine, dirty, setPristine(b)', 'Has the user changed it.'],
  ['root.getComponent(key)', 'Another field’s instance; root is the form.'],
  ['rows[i].key, addRow(r), removeRow(i)', 'Grids: each row’s field instances and row editing.'],
  ['parent, components, everyComponent(fn)', 'Walk the tree.'],
  ['emit(name, payload), on(name, fn)', 'Custom events (Logic triggers can listen to them).'],
  ['redraw(), triggerChange()', 'Re-run the form after editing data directly outside a change.'],
  ['interpolate(t), t(text), evaluate(code)', 'Templates, translation, run another script.'],
];

/** The collapsible “Variables” table under a JavaScript editor, like Form.io's builder. */
export function ScriptHelp({ returns }: { returns: ScriptReturn }) {
  return (
    <details className="vb-script-help">
      <summary>{RETURNS[returns]} <span className="vb-script-help-more">Variables and the instance API</span></summary>
      <table>
        <tbody>
          {VARS.map(([k, d]) => (
            <tr key={k}>
              <th scope="row"><code>{k}</code></th>
              <td>{d}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="vb-script-help-head"><code>instance</code> / <code>form.getComponent(key)</code></p>
      <table>
        <tbody>
          {API.map(([k, d]) => (
            <tr key={k}>
              <th scope="row"><code>{k}</code></th>
              <td>{d}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}
