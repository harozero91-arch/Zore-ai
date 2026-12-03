import test from "node:test";
import assert from "node:assert/strict";
import { EMPLOYEE_PROFILES } from "../src/employee-character-system.js";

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
