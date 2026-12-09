/* Urja site runtime: renders the page template with Preact. Static build of the Claude Design pages. */
(function () {
  var P = window.preact, h = P.h, Fragment = P.Fragment;
  var HOLE = /\{\{\s*([^}]*?)\s*\}\}/g, WHOLE = /^\{\{\s*([^}]*?)\s*\}\}$/;

  function lookup(scope, path) {
    if (path === 'true') return true;
    if (path === 'false') return false;
    if (path === 'null') return null;
    if (/^-?\d+(\.\d+)?$/.test(path)) return parseFloat(path);
    if (/^(['"]).*\1$/.test(path)) return path.slice(1, -1);
    var parts = path.split('.'), v = scope;
    for (var i = 0; i < parts.length; i++) { if (v == null) return undefined; v = v[parts[i]]; }
    return v;
  }
  function interp(str) {
    return function (scope) {
      return str.replace(HOLE, function (_, p) { var v = lookup(scope, p); return v == null ? '' : String(v); });
    };
  }

  // A subtree with no holes renders once and is never diffed again.
  var StaticC = function (props) { P.Component.call(this, props); };
  StaticC.prototype = Object.create(P.Component.prototype);
  StaticC.prototype.shouldComponentUpdate = function () { return false; };
  StaticC.prototype.render = function (props) { return props.v; };

  function compileChildren(node) {
    var out = [];
    node.childNodes.forEach(function (c) { var f = compile(c); if (f) out.push(f); });
    return out;
  }
  function runAll(fns, scope) {
    var r = [];
    for (var i = 0; i < fns.length; i++) { var f = fns[i]; r.push(f.fn ? f.fn(scope) : f.v); }
    return r;
  }

  // returns {v: staticVNode} or {fn: scope => vnode}
  function compile(node) {
    if (node.nodeType === 3) {
      var t = node.nodeValue;
      return t.indexOf('{{') < 0 ? { v: t, txt: true } : { fn: interp(t) };
    }
    if (node.nodeType !== 1) return null;
    var tag = node.localName;
    if (tag === 'sc-if') {
      var cp = (node.getAttribute('value') || '').match(WHOLE), path = cp ? cp[1] : 'false';
      var kids = wrap(compileChildren(node));
      return { fn: function (scope) { return lookup(scope, path) ? h(Fragment, null, runAll(kids, scope)) : null; } };
    }
    if (tag === 'sc-for') {
      var lp = (node.getAttribute('list') || '').match(WHOLE), lpath = lp ? lp[1] : '', as = node.getAttribute('as') || 'item';
      var fk = wrap(compileChildren(node));
      return { fn: function (scope) {
        var list = lookup(scope, lpath) || [];
        return h(Fragment, null, list.map(function (it, i) {
          var s = Object.create(scope); s[as] = it; s.$index = i;
          return h(Fragment, { key: i }, runAll(fk, s));
        }));
      } };
    }
    var attrs = [], dyn = false;
    for (var i = 0; i < node.attributes.length; i++) {
      var a = node.attributes[i], name = a.name, val = a.value;
      if (name.indexOf('hint-') === 0) continue;
      if (name === 'onchange' && node.localName === 'input') name = 'oninput';
      if (name === 'contenteditable' || name === 'data-dc-id') continue;
      var w = val.match(WHOLE);
      if (w) { attrs.push([name, 1, w[1]]); dyn = true; }
      else if (val.indexOf('{{') >= 0) { attrs.push([name, 2, interp(val)]); dyn = true; }
      else attrs.push([name, 0, val]);
    }
    var ch = compileChildren(node);
    var allStatic = !dyn && ch.every(function (c) { return !c.fn; });
    function make(scope) {
      var props = {};
      for (var j = 0; j < attrs.length; j++) {
        var at = attrs[j];
        props[at[0]] = at[1] === 0 ? at[2] : at[1] === 1 ? lookup(scope, at[2]) : at[2](scope);
      }
      return h(tag, props, runAll(ch, scope));
    }
    if (allStatic) return { v: make({}), raw: true };
    ch = wrap(ch);
    return { fn: make };
  }

  // static element subtrees next to dynamic content render once and are never diffed again
  function wrap(fns) { return fns.map(function (f) { return f.raw ? { v: h(StaticC, { v: f.v }) } : f; }); }

  window.DCLogic = function (props) { P.Component.call(this, props); this.state = this.state || {}; };
  window.DCLogic.prototype = Object.create(P.Component.prototype);
  window.DCLogic.prototype.constructor = window.DCLogic;

  function boot() {
    var tpl = document.getElementById('dc-template');
    var scr = document.getElementById('dc-logic');
    var root = document.getElementById('dc-root');
    var defaults = {};
    try { var dp = JSON.parse(scr.getAttribute('data-props') || '{}'); Object.keys(dp).forEach(function (k) { if (k[0] !== '$' && 'default' in dp[k]) defaults[k] = dp[k].default; }); } catch (e) {}
    // compile with static wrapping applied at every level that has dynamic siblings
    var top = wrap(compileChildren(tpl.content));
    var Component = new Function('DCLogic', scr.textContent + '\nreturn Component;')(window.DCLogic);
    Component.prototype.render = function () {
      var vals = this.renderVals ? this.renderVals() : {};
      return h(Fragment, null, runAll(top, vals));
    };
    P.render(h(Component, defaults), root);
    if (location.hash) { var el = document.getElementById(location.hash.slice(1)); if (el) setTimeout(function () { el.scrollIntoView(); }, 60); }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
