import test from "node:test";
import assert from "node:assert/strict";
import { EMPLOYEE_PROFILES, getCollaborators, getEmployeeRoster } from "../src/employee-character-system.js";

const REQUIRED_SKILLS = [
  "literasi pemrograman lintas bidang",
  "memahami struktur folder",
  "mampu menulis atau mengubah kode sederhana",
  "membaca JSON, Markdown, log, pesan error",
  "memeriksa konsistensi kode dengan brief",
  "menjelaskan perubahan kode, alasan, dampak, dan risiko",
  "tidak mengarang file, kode, hasil eksekusi, atau hasil pengujian"
];

const SPECIALIST_CHECKS = [
  [0, "visi perusahaan"],
  [1, "orkestrasi tim multidisiplin"],
  [2, "penulisan skenario profesional"],
  [3, "storyboard sinematik"],
  [4, "desain karakter profesional"],
  [5, "environment design"],
  [6, "JavaScript dan TypeScript"],
  [7, "SVG authoring"],
  [8, "menelusuri internet"],
  [9, "Blender Python"],
  [10, "Blender Python"],
  [11, "debugging berbasis console"]
];

test("roster memiliki tepat 12 karyawan dengan ID dan indeks unik 0–11", () => {
  assert.equal(EMPLOYEE_PROFILES.length, 12);
  assert.deepEqual(EMPLOYEE_PROFILES.map((employee) => employee.idx), Array.from({ length: 12 }, (_, i) => i));
  assert.equal(new Set(EMPLOYEE_PROFILES.map((employee) => employee.id)).size, 12);
});

test("setiap karyawan memiliki seluruh kompetensi literasi coding wajib", () => {
  for (const employee of EMPLOYEE_PROFILES) {
    const skills = employee.skills.join(" ").toLowerCase();
    for (const required of REQUIRED_SKILLS) {
      assert.ok(
        skills.includes(required.toLowerCase()),
        `${employee.name} (idx ${employee.idx}) belum memiliki skill wajib: ${required}`
      );
    }
  }
});

test("setiap karyawan mempertahankan kompetensi spesialis sesuai peran", () => {
  for (const [idx, expectedSkill] of SPECIALIST_CHECKS) {
    const employee = EMPLOYEE_PROFILES.find((item) => item.idx === idx);
    assert.ok(employee, `Karyawan indeks ${idx} tidak ditemukan`);
    assert.ok(
      employee.skills.some((skill) => skill.toLowerCase().includes(expectedSkill.toLowerCase())),
      `${employee.name} belum memiliki kompetensi spesialis: ${expectedSkill}`
    );
  }
});

test("Bima tetap ada sebagai profil tetapi dikeluarkan dari susunan dan kolaborasi pekerjaan", () => {
  const bima = EMPLOYEE_PROFILES.find((employee) => employee.idx === 4);
  assert.ok(bima, "Profil Bima harus tetap ada");
  assert.equal(bima.name, "Bima Santoso");
  assert.equal(bima.workEligible, false);
  assert.equal(bima.workStatus, "non-assigned");
  assert.equal(getEmployeeRoster().length, 12);
  assert.equal(getEmployeeRoster().find((employee) => employee.idx === 4)?.workEligible, false);
  for (const employee of EMPLOYEE_PROFILES.filter((item) => item.idx !== 4)) {
    assert.ok(!getCollaborators(employee.id).some((collaborator) => collaborator.idx === 4), `${employee.name} tidak boleh diarahkan berkolaborasi dengan Bima`);
  }
});

test("Naufal tetap menjadi spesialis utama rekayasa perangkat lunak", () => {
  const naufal = EMPLOYEE_PROFILES.find((employee) => employee.idx === 11);
  assert.equal(naufal?.name, "Naufal Pradana");
  assert.match(naufal?.role ?? "", /Software Engineer/);
  const skills = naufal.skills.join(" ").toLowerCase();
  for (const skill of ["arsitektur aplikasi", "integrasi api", "root-cause analysis", "unit test"]) {
    assert.ok(skills.includes(skill), `Keahlian utama Naufal tidak ditemukan: ${skill}`);
  }
});

import { readFileSync } from "node:fs";

test("new task and innovation assignment selectors exclude non-assigned employees", () => {
  const source = readFileSync(new URL("../src/main.js", import.meta.url), "utf8");
  assert.match(source, /filter\(e=>e\.idx>0&&e\.workEligible!==false\)/);
  assert.match(source, /employee\.workEligible===false/);
});

test("worker pipeline excludes Bima from all new task plans", () => {
  const source = readFileSync(new URL("../supabase/functions/office-worker/index.ts", import.meta.url), "utf8");
  assert.match(source, /const availableStaff = staff\.filter\(e => e\.idx !== 4\)/);
  assert.match(source, /buildPlan\(raw, availableStaff, creativeWritingTask\)/);
  assert.doesNotMatch(source, /employee_idx: 4, title: "Character design source — Bima Santoso"/);
});

test("employee profile opens in a touch-friendly modal using delegated click handling", () => {
  const source = readFileSync(new URL("../src/main.js", import.meta.url), "utf8");
  const styles = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8");
  assert.match(source, /document\.addEventListener\("click",handleEmployeeProfileClick,true\)/);
  assert.match(source, /data-org-profile/);
  assert.match(source, /employee-profile-dialog/);
  assert.match(source, /dialog\.showModal\(\)/);
  assert.match(source, /data-profile-close/);
  assert.match(styles, /\.employee-profile-dialog::backdrop/);
  assert.match(styles, /@media \(max-width: 600px\)/);
});

test("employee profile handler rejects unknown employee IDs instead of showing a wrong profile", () => {
  const source = readFileSync(new URL("../src/main.js", import.meta.url), "utf8");
  assert.match(source, /EMPLOYEE_PROFILES\.find\(e=>e\.id===String\(id\)\)/);
  assert.match(source, /Profil karyawan tidak ditemukan/);
});

test("virtual office ZIP loader uses the bundled JSZip dependency instead of a runtime CDN", () => {
  const packageJson = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  const source = readFileSync(new URL("../src/babylon-preview.js", import.meta.url), "utf8");
  assert.ok(packageJson.dependencies?.jszip, "JSZip must be installed as a local project dependency");
  assert.match(source, /import JSZip from ["']jszip["']/);
  assert.doesNotMatch(source, /cdn\.jsdelivr\.net\/npm\/jszip/);
});
