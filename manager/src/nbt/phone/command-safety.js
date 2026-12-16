// SPDX-License-Identifier: GPL-3.0-only
// check command paths and classify read-only commands
const { posix } = require('node:path');
const { RT, PLUGIN, SLOT_LINK, SLOT_INFO, SLOT_LOADED } = require('./paths');
const { shellWords } = require('./shell-words');

const CHANGES = new Set(['rm', 'rmdir', 'mv', 'cp', 'touch', 'mkdir', 'chmod', 'ln']);
const READS = new Set(['uname', 'test', 'ls', 'cksum', 'cat', 'pidin', 'grep', 'sed', 'true', 'sloginfo', 'tail']);
const PROGRAMS = new Set(['native_service', 'nbt_cluster']);
const SEPARATORS = new Set(['&&', '||', ';', '(', ')', '|', '&']);
const ALLOWED = [RT, PLUGIN, SLOT_LINK, SLOT_INFO, SLOT_LOADED];

function simpleCommands(command) {
  const result = [];
  let words = [];
  let targets = [];
  let redirect = false;
  for (const token of [...shellWords(command), ';']) {
    if (SEPARATORS.has(token)) {
      if (words.length || targets.length) result.push([words, targets]);
      words = [];
      targets = [];
    } else if (token === '>' || token === '>>') {
      redirect = true;
    } else if (redirect) {
      targets.push(token);
      redirect = false;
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

function refused(command) {
  let commands;
  try {
    commands = simpleCommands(command);
  } catch (error) {
    return 'cannot read the command (' + error.message + ')';
  }
  let cwd;
  for (let [words, targets] of commands) {
    while (words[0]?.includes('=') && !words[0].startsWith('/')) words = words.slice(1);
    for (const target of targets) {
      if (target === '/dev/null') continue;
      const problem = outside(target, cwd);
      if (problem) return 'writes ' + problem;
    }
    if (!words.length) continue;
    const verb = words[0].split('/').at(-1);
    const args = words.slice(1).filter(word => !word.startsWith('-'));
    if (verb === 'cd') {
      const problem = args.length ? outside(args[0], cwd) : 'cd without a folder';
      if (problem) return problem;
      cwd = normalize(args[0].startsWith('/') ? args[0] : cwd + '/' + args[0]);
    } else if (CHANGES.has(verb)) {
      const problem = changeProblem(verb, args, cwd);
      if (problem) return problem;
    } else if (verb === 'slay' && !PROGRAMS.has(args.at(-1))) {
      return 'slay of a program that is not ours: ' + words.join(' ');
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
