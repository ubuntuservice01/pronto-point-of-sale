import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizePersonalProfile,profileAvatar} from '../src/personal-profile.js';
test('Personal profile validates contact and only accepts compact JPEG avatars',()=>{
 assert.deepEqual(normalizePersonalProfile({phone:' +258 84 123 4567 ',address:' Bairro ',role:'owner'}),{phone:'+258 84 123 4567',address:'Bairro',avatar:''});
 assert.throws(()=>normalizePersonalProfile({phone:'abc'}));
 assert.throws(()=>normalizePersonalProfile({address:'a'.repeat(301)}));
 assert.throws(()=>normalizePersonalProfile({avatar:'https://example.com/photo'}));
 assert.match(profileAvatar({avatar:'<script>'}),/<svg/);
});
