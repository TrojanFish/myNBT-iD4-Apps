// SPDX-License-Identifier: GPL-3.0-only
// check command paths and classify read-only commands
const { posix } = require('node:path');
const { RT, PLUGIN, SLOT_LINK, SLOT_INFO, SLOT_LOADED } = require('./paths');
const { shellWords } = require('./shell-words');

const CHANGES = new Set(['rm', 'rmdir', 'mv', 'cp', 'touch', 'mkdir', 'chmod', 'ln']);
const READS = new Set(['uname', 'test', 'ls', 'cksum', 'cat', 'pidin', 'grep', 'sed', 'true', 'sloginfo', 'tail']);
const OTHERS = new Set(['cd', 'echo', 'slay']);
const PROGRAMS = new Set(['native_service', 'nbt_cluster']);
const SEPARATORS = new Set(['&&', '||', ';', '(', ')', '|', '&']);
const OPERATOR_CHARS = '();<>|&';
const ALLOWED = [RT, PLUGIN, SLOT_LINK, SLOT_INFO, SLOT_LOADED];

const isOperators = token => token.length > 0 && [...token].every(char => OPERATOR_CHARS.includes(char));

function simpleCommands(command) {
  const result = [];
  let words = [];
  let targets = [];
  let redirect = null;
  for (const token of [...shellWords(command), ';']) {
    if (SEPARATORS.has(token)) {
      if (words.length || targets.length) result.push([words, targets, token]);
      words = [];
      targets = [];
    } else if (token === '>' || token === '>>' || token === '>&') {
      redirect = token;
    } else if (redirect) {
      if (!(redirect === '>&' && (/^\d+$/.test(token) || token === '-'))) targets.push(token);
      redirect = null;
    } else if (isOperators(token)) {
      throw new Error('a shell operator the check does not follow: ' + token);
    } else {
      words.push(token);
    }
  }
  return result;
}

function normalize(path) {
  const prefix = path.startsWith('//') && !path.startsWith('///') ? '/' : '';
  return prefix + (posix.normalize(path).replace(/\/$/, '') || '/');
}

function outside(path, cwd) {
  if (/[*?\[$`~]/.test(path)) return 'a wildcard or variable in ' + path;
  if (!path.startsWith('/')) {
    if (!cwd) return 'a relative path without a cd into our folders: ' + path;
    path = cwd + '/' + path;
  }
  if (path.split('/').some(part => part === '.' || part === '..')) return "'.' or '..' in " + path;
  path = normalize(path);
  if (!ALLOWED.some(base => path === base || path.startsWith(base + '/'))) return 'outside our folders: ' + path;
  return null;
}

function changeProblem(verb, args, cwd) {
  if (verb === 'chmod') args = args.slice(1);
  if (!args.length) return verb + ' without a path';
  for (const arg of args) {
    if (arg === '2') continue;
    const problem = outside(arg, cwd);
    if (problem) return verb + ': ' + problem;
  }
  return null;
}

function liveSyntax(command) {
  let state = null;
  let start = 0;
  for (let index = 0; index < command.length; index += 1) {
    const char = command[index];
    if (state !== "'" && char === '\\') {
      index += 1;
      continue;
    }
    if (state !== "'" && (char === '`' || command.startsWith('$(', index))) {
      return 'a command substitution';
    }
    if ((char === "'" || char === '"') && (state === null || state === char)) {
      if (state && isOperators(command.slice(start, index))) {
        return 'a quoted shell operator: ' + command.slice(start - 1, index + 1);
      }
      state = state ? null : char;
      start = index + 1;
    }
  }
  return null;
}

function refused(command) {
  const syntax = liveSyntax(command);
  if (syntax) return syntax;
  let commands;
  try {
    commands = simpleCommands(command);
  } catch (error) {
    return 'cannot read the command (' + error.message + ')';
  }
  let cwd;
  let last = '&&';
  for (let [words, targets, after] of commands) {
    if (last !== '&&') cwd = undefined;
    last = after;
    while (words[0]?.includes('=') && !words[0].startsWith('/')) words = words.slice(1);
    for (const target of targets) {
      if (target === '/dev/null') continue;
      const problem = outside(target, cwd);
      if (problem) return 'writes ' + problem;
    }
    if (!words.length) continue;
    const verb = words[0].split('/').at(-1);
    if (!CHANGES.has(verb) && !READS.has(verb) && !OTHERS.has(verb)) {
      return 'a program the installer does not run: ' + verb;
    }
    const args = words.slice(1).filter(word => !word.startsWith('-'));
    if (verb === 'cd') {
      const problem = args.length ? outside(args[0], cwd) : 'cd without a folder';
      if (problem) return problem;
      cwd = normalize(args[0].startsWith('/') ? args[0] : cwd + '/' + args[0]);
    } else if (CHANGES.has(verb)) {
      const problem = changeProblem(verb, args, cwd);
      if (problem) return problem;
    } else if (verb === 'slay') {
      const names = words.slice(1).filter((word, index) => !word.startsWith('-') && words[index] !== '-s');
      if (!names.length || names.some(name => !PROGRAMS.has(name))) {
        return 'slay of a program that is not ours: ' + words.join(' ');
      }
    }
  }
  return null;
}

function readsOnly(command) {
  try {
    return simpleCommands(command).every(([words, targets]) =>
      targets.every(target => target === '/dev/null') && (!words.length || READS.has(words[0].split('/').at(-1))));
  } catch {
    return false;
  }
}

module.exports = { simpleCommands, refused, readsOnly };
