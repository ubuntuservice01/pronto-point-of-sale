import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeAnnouncement,renderHeaderAnnouncements,renderAdminAnnouncementForm} from '../src/header-announcements.js';
test('Header announcements are bounded, escaped, global-first and optional',()=>{assert.equal(normalizeAnnouncement('  Aviso \n geral  '),'Aviso geral');assert.throws(()=>normalizeAnnouncement('a'.repeat(241)));assert.equal(renderHeaderAnnouncements([]),'');const html=renderHeaderAnnouncements([{scope_key:'business',message:'<script>'},{scope_key:'global',message:'Aviso'}]);assert.ok(html.indexOf('Ubuntu Service: Aviso')<html.indexOf('Empresa:'));assert.doesNotMatch(html,/<script>/);assert.match(renderAdminAnnouncementForm({message:'<img>'}),/&lt;img&gt;/);});
