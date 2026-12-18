// Publica las reglas de Firestore del repo en Firebase (lo lanza el workflow "Publicar reglas").
// RULES_FILE: firestore.rules (definitivas) o firestore.transition.rules (vuelta atrás).
import { initializeApp, cert } from 'firebase-admin/app';
import { getSecurityRules } from 'firebase-admin/security-rules';
import { readFileSync, appendFileSync } from 'node:fs';

const file = process.env.RULES_FILE || 'firestore.rules';
if (!['firestore.rules', 'firestore.transition.rules'].includes(file)) throw new Error(`Archivo no permitido: ${file}`);
initializeApp({ credential: cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)) });
const source = readFileSync(`../../${file}`, 'utf8');
const rules = getSecurityRules();
const ruleset = await rules.releaseFirestoreRulesetFromSource(source);
const live = await rules.getFirestoreRuleset();
const msg = `Reglas publicadas: ${file}\nRuleset: ${ruleset.name}\nActivo ahora: ${live.name}\n`;
console.log(msg);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, msg);
if (live.name !== ruleset.name) throw new Error('El ruleset activo no coincide con el publicado');
