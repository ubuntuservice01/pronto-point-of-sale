import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizePersonalProfile,profileAvatar,familyContactsComplete} from '../src/personal-profile.js';
test('Personal profile validates contact and only accepts compact JPEG avatars',()=>{
 assert.deepEqual(normalizePersonalProfile({phone:' +258 84 123 4567 ',address:' Bairro ',role:'owner'}),{phone:'+258 84 123 4567',address:'Bairro',avatar:'',family1_name:'',family1_relationship:'',family1_phone:'',family2_name:'',family2_relationship:'',family2_phone:''});
 assert.throws(()=>normalizePersonalProfile({phone:'abc'}));
 assert.throws(()=>normalizePersonalProfile({address:'a'.repeat(301)}));
 assert.throws(()=>normalizePersonalProfile({avatar:'https://example.com/photo'}));
 assert.match(profileAvatar({avatar:'<script>'}),/<svg/);
});

test('Both family contacts are required for a save and must have distinct valid numbers',()=>{
 const valid={family1_name:'Pessoa A',family1_relationship:'Mãe',family1_phone:'+258 84 111 1111',family2_name:'Pessoa B',family2_relationship:'Irmão',family2_phone:'+258 87 222 2222'};
 assert.equal(familyContactsComplete(valid),true);
 assert.equal(familyContactsComplete({}),false);
 assert.throws(()=>normalizePersonalProfile({},true),/family_contacts_required/);
 assert.throws(()=>normalizePersonalProfile({...valid,family2_phone:'258841111111'},true),/family_contacts_required/);
 assert.equal(normalizePersonalProfile(valid,true).family2_relationship,'Irmão');
});
