import{dn as e,t}from"./Game-C5E_5lh8.js";(function(){let e=document.createElement(`link`).relList;if(e&&e.supports&&e.supports(`modulepreload`))return;for(let e of document.querySelectorAll(`link[rel="modulepreload"]`))n(e);new MutationObserver(e=>{for(let t of e)if(t.type===`childList`)for(let e of t.addedNodes)e.tagName===`LINK`&&e.rel===`modulepreload`&&n(e)}).observe(document,{childList:!0,subtree:!0});function t(e){let t={};return e.integrity&&(t.integrity=e.integrity),e.referrerPolicy&&(t.referrerPolicy=e.referrerPolicy),t.credentials=e.crossOrigin===`use-credentials`?`include`:e.crossOrigin===`anonymous`?`omit`:`same-origin`,t}function n(e){if(e.ep)return;e.ep=!0;let n=t(e);fetch(e.href,n)}})(),e.prototype.copy=function(e,t=!0){if(this.name=e.name,this.up.copy(e.up),this.position.copy(e.position),this.rotation.order=e.rotation.order,this.quaternion.copy(e.quaternion),this.scale.copy(e.scale),this.matrix.copy(e.matrix),this.matrixWorld.copy(e.matrixWorld),this.matrixAutoUpdate=e.matrixAutoUpdate,this.matrixWorldAutoUpdate=e.matrixWorldAutoUpdate,this.matrixWorldNeedsUpdate=e.matrixWorldNeedsUpdate,this.layers.mask=e.layers.mask,this.visible=e.visible,this.castShadow=e.castShadow,this.receiveShadow=e.receiveShadow,this.frustumCulled=e.frustumCulled,this.renderOrder=e.renderOrder,this.animations=e.animations.slice(),t===!0)for(let t=0;t<e.children.length;t++){let n=e.children[t];this.add(n.clone())}return this};var n=`
╔═ Kaushik DB ══════════╗
║ Thank you for visiting my portfolio, you sneaky developer!
║ Mail      ⇒ kaushikdb2004@gmail.com
║ GitHub    ⇒ https://github.com/NEXxUS-07
║ LinkedIn  ⇒ https://www.linkedin.com/in/kaushikdb
╚═══════════════════════╝

╔═ Credits ═════════════╗
║ Built on open source code under the MIT license ⇒ /folio/license.md
║ Music by Kounine, CC0 ⇒ https://linktr.ee/Kounine
║ Three.js (release: 187) ⇒ https://threejs.org/
║ Rapier ⇒ https://rapier.rs/   Howler.js ⇒ https://howlerjs.com/
╚═══════════════════════╝

╔═ Debug ═══════════════╗
║ You can access the debug mode by adding #debug at the end of the URL and reloading.
║ Press [V] to toggle the free camera.
╚═══════════════════════╝
`,r=``,i=[],a={letter:`color: #ffffff; font: 400 1em monospace;`,pipe:`color: #D66FFF; font: 400 1em monospace;`},o=null;for(let e=0;e<n.length;e++){let t=n[e],s=t.match(/[╔║═╗╚╝╔╝]/)?`pipe`:`letter`;s!==o&&(o=s,r+=`%c`,i.push(a[o])),r+=t}var s=[r,...i];addEventListener(`vite:preloadError`,()=>{let e=Number(sessionStorage.getItem(`ride-reloaded`)??0);Date.now()-e<6e4||(sessionStorage.setItem(`ride-reloaded`,String(Date.now())),location.reload())}),console.log(...s),window.game=new t,location.protocol===`https:`&&fetch(`/api/studio?op=visit`,{method:`POST`,headers:{"Content-Type":`application/json`,"X-Studio":`1`},body:`{"view":"tour"}`}).catch(()=>{});