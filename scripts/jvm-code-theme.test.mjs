import assert from 'node:assert/strict';
import { test } from 'node:test';
import { jvmTokenStyles } from './jvm-code-theme.mjs';

async function stylesByName(language, code) {
  const lines = code.split('\n');
  const styles = new Map();
  for (const { line, start, end, ...style } of await jvmTokenStyles(language, code)) {
    const name = lines[line].slice(start, end);
    const entries = styles.get(name) ?? [];
    entries.push(style);
    styles.set(name, entries);
  }
  return styles;
}

test('Kotlin styles companion members, shadowed locals, parameters and literals', async () => {
  const styles = await stylesByName('kotlin', `
class Welcome {
    companion object Defaults {
        var visits = 0
    }
    fun greet(player: String): String {
        visits++
        var visits = visits
        visits++
        val enabled = true
        return player.trim()
    }
}`);
  assert.deepEqual(styles.get('visits').map(style => [style.role, !!style.bold, style.italic, style.underline]), [
    ['global', true, true, true],
    ['global', false, true, true],
    ['local', true, false, true],
    ['global', false, true, true],
    ['local', false, false, true],
  ]);
  assert.deepEqual(styles.get('player'), [{ role: 'parameter', bold: true }, { role: 'parameter' }]);
  assert.deepEqual(styles.get('String'), [{ role: 'type', bold: true }, { role: 'type', bold: true }]);
  assert.deepEqual(styles.get('trim'), [{ role: 'function' }]);
  assert.deepEqual(styles.get('true'), [{ role: 'literal', bold: true }]);
  assert.deepEqual(styles.get('0'), [{ role: 'number', bold: true }]);
});

test('Java styles declarations and local uses without coloring an unrelated receiver member', async () => {
  const styles = await stylesByName('java', `
class Welcome {
    static final int LIMIT = 10;
    static String greet(String player) {
        String message = "🌱 " + player;
        other.message = message;
        return message;
    }
}`);
  assert.deepEqual(styles.get('LIMIT'), [{ role: 'global', bold: true, italic: true, underline: false }]);
  assert.deepEqual(styles.get('greet'), [{ role: 'function', bold: true, italic: true }]);
  assert.deepEqual(styles.get('player'), [{ role: 'parameter', bold: true }, { role: 'parameter' }]);
  assert.deepEqual(styles.get('message').map(style => [style.role, !!style.bold, style.underline]), [
    ['local', true, true],
    ['local', false, true],
    ['local', false, true],
  ]);
});

test('Kotlin and Java style annotation names and the at sign, not their arguments', async () => {
  const kotlin = await stylesByName('kotlin', `
@file:JvmName("X")
@Suppress("x")
class Welcome(@field:Json val name: Int) {
    @Volatile var seen: Int = 0
}`);
  assert.deepEqual(kotlin.get('@'), Array(4).fill({ role: 'annotation' }));
  for (const name of ['JvmName', 'Suppress', 'Json', 'Volatile']) assert.deepEqual(kotlin.get(name), [{ role: 'annotation' }]);
  assert.deepEqual(kotlin.get('Int'), [{ role: 'type', bold: true }, { role: 'type', bold: true }]);

  const java = await stylesByName('java', `
@Suppress("x")
class Welcome {
    @Override public String toString() { return Other.NAME; }
}`);
  assert.deepEqual(java.get('@'), Array(2).fill({ role: 'annotation' }));
  for (const name of ['Suppress', 'Override']) assert.deepEqual(java.get(name), [{ role: 'annotation' }]);
});
