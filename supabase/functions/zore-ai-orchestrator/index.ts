import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Expose-Headers": "Retry-After, X-ZORE-Error-Code",
};
const json = (body: unknown, status = 200, extraHeaders: Record<string, string> = {}) => new Response(JSON.stringify(body), {
  status, headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store", ...extraHeaders },
});

Deno.serve(async (req: Request) => {
  let activeAction = "unknown";
  let activeEmployeeIdx: number | null = null;
  let activeOwnerId: string | null = null;
  let adminClient: any = null;
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ ok: false, error: "METHOD_NOT_ALLOWED", message: "Method not allowed", http_status: 405 }, 405);
  try {
    const url = Deno.env.get("SUPABASE_URL")!;
    const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
    const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const auth = req.headers.get("Authorization");
    if (!auth) return json({ error: "Unauthorized" }, 401);
    const userClient = createClient(url, anon, { global: { headers: { Authorization: auth } } });
    const { data: { user }, error: authError } = await userClient.auth.getUser();
    if (authError || !user) return json({ error: "Unauthorized" }, 401);
    activeOwnerId = user.id;
    adminClient = createClient(url, service);
    const admin = adminClient;
    const body = await req.json();
    const action = String(body.action || "");
    const employeeIdx = Number(body.employee_idx);
    activeAction = action;
    activeEmployeeIdx = Number.isInteger(employeeIdx) ? employeeIdx : null;
    if (!["employee_check", "start_discussion", "start_natural_chat", "start_group_chat", "continue_natural_chat", "chat_history", "chat_list", "autonomous_chat_tick", "social_encounter", "autonomous_mind_tick"].includes(action)) return json({ error: "Action tidak dikenal." }, 400);

    const [staffRes, profilesRes, mindsRes] = await Promise.all([
      admin.from("office_employees").select("idx,name,role,persona").eq("owner_id", user.id).order("idx"),
      admin.from("office_employee_ai_profiles").select("employee_idx,provider,model,system_instructions,temperature,max_output_tokens,enabled").eq("owner_id", user.id).eq("enabled", true),
      admin.from("office_employee_minds").select("employee_idx,core_identity,ambition,long_term_goal,current_goal,motivation_state,initiative,last_reflection,growth_notes,updated_at").eq("owner_id", user.id),
    ]);
    if (staffRes.error || profilesRes.error || mindsRes.error) throw staffRes.error || profilesRes.error || mindsRes.error;
    const staff = staffRes.data || [];
    const profiles = profilesRes.data || [];
    const minds = mindsRes.data || [];
    if (!staff.length) return json({ error: "EMPLOYEE_ROSTER_EMPTY", message: "Roster office_employees untuk akun ini kosong." }, 409);
    const agentFor = (idx: number) => {
      const person = staff.find((x: any) => x.idx === idx);
      const profile = profiles.find((x: any) => x.employee_idx === idx);
      const mind = minds.find((x: any) => x.employee_idx === idx);
      if (!person || !profile) throw new Error("Profil AI belum aktif untuk employee_idx " + idx);
      return { person, profile, mind };
    };
    // Hermes is the single orchestration gateway for every employee inference.
    // Each request receives a short-lived, one-use task-scoped token; Gemini remains
    // the only model provider behind Hermes.
    const callModel = async (agent: any, prompt: string, context: string) => {
      const system = [
        "Anda adalah agen individual ZORE AI. Jangan meniru identitas agen lain.",
        "Identitas: " + agent.person.name + ". Jabatan: " + agent.person.role + ".",
        "Kepribadian: " + agent.person.persona,
        "Instruksi keahlian: " + agent.profile.system_instructions,
        "Memori kerja: " + JSON.stringify(agent.mind || {}),
        "Berpikir dan berbicara sesuai keahlian. Untuk percakapan sehari-hari, gunakan bahasa lisan alami, hangat, singkat, dan sesuai persona.",
        "Jangan mengaku telah mengubah database, membuat file, menjalankan tes, atau menyelesaikan pekerjaan tanpa tool dan bukti.",
        "Hermes mengoordinasikan alur kerja; setiap karyawan tetap agen spesialis yang mandiri dan boleh berkolaborasi. Jangan mengambil alih identitas agen lain.",
        "Gunakan Bahasa Indonesia, ringkas namun substantif."
      ].join("\n");
      const { data: task, error: taskError } = await admin.from("office_tasks")
        .select("id").eq("owner_id", user.id).order("updated_at", { ascending: false }).limit(1).maybeSingle();
      if (taskError) throw taskError;
      if (!task?.id) throw new Error("HERMES_TASK_SCOPE_UNAVAILABLE: belum ada task untuk token Hermes sementara.");
      const tokenBytes = crypto.getRandomValues(new Uint8Array(32));
      const token = Array.from(tokenBytes).map((b) => b.toString(16).padStart(2, "0")).join("");
      const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
      const tokenHash = Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
      const { data: grant, error: grantError } = await admin.from("hermes_task_tokens").insert({
        token_hash: tokenHash, owner_id: user.id, task_id: task.id,
        expires_at: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
        max_requests: 1, request_count: 0
      }).select("id").single();
      if (grantError) throw grantError;
      try {
        const response = await fetch(url + "/functions/v1/hermes-gateway", {
          method: "POST",
          headers: { "Authorization": "Bearer " + token, "Content-Type": "application/json" },
          body: JSON.stringify({
            model: String(agent.profile.model || "gemini-3.8-flash"),
            temperature: Number(agent.profile.temperature || 0.45),
            max_tokens: Math.min(700, Number(agent.profile.max_output_tokens || 700)),
            messages: [
              { role: "system", content: system },
              { role: "user", content: context + "\n\nTUGAS ANDA:\n" + prompt }
            ]
          }),
          signal: AbortSignal.timeout(40000)
        });
        const data = await response.json();
        if (!response.ok) {
          const gatewayError = new Error("Hermes Gateway HTTP " + response.status + ": " + (data.error?.message || "request failed")) as Error & { httpStatus?: number; retryAfter?: string; gatewayCode?: string };
          gatewayError.httpStatus = response.status;
          gatewayError.retryAfter = response.headers.get("retry-after") || "";
          gatewayError.gatewayCode = String(data.error?.type || data.type || "gateway_error");
          throw gatewayError;
        }
        const output = String(data.choices?.[0]?.message?.content || "").trim();
        if (!output) throw new Error("Hermes Gateway mengembalikan output kosong.");
        return { output, provider: "gemini", model: String(data.model || agent.profile.model || "gemini-3.8-flash"), gateway: "hermes" };
      } finally {
        const { error: revokeError } = await admin.from("hermes_task_tokens")
          .update({ revoked_at: new Date().toISOString() }).eq("id", grant.id);
        if (revokeError) console.error("Hermes one-use token revoke failed", revokeError);
      }
    };


    // Autonomous cognition cycle: each tick lets two employees independently reflect,
    // choose a realistic next action, and publish intent for the 2D side-view office to consume.
    if (action === "autonomous_mind_tick") {
      const now = Date.now();
      const { data: tasks, error: taskError } = await admin.from("office_tasks")
        .select("id,employee_idx,title,instructions,status,updated_at")
        .eq("owner_id", user.id)
        .in("status", ["in_progress","processing","queued","pending"])
        .order("updated_at", { ascending: false }).limit(24);
      if (taskError) throw taskError;
      const { data: recentMemories, error: memoryError } = await admin.from("office_ai_employee_memories")
        .select("employee_idx,memory,memory_type,created_at")
        .eq("owner_id", user.id).order("created_at", { ascending: false }).limit(48);
      if (memoryError) throw memoryError;
      const stale = staff.map((person: any) => {
        const mind = minds.find((m: any) => Number(m.employee_idx) === Number(person.idx));
        const updated = mind?.updated_at ? new Date(mind.updated_at).getTime() : 0;
        return { idx: Number(person.idx), updated };
      }).sort((a: any,b: any) => a.updated-b.updated).slice(0,2);
      const results: any[] = [];
      for (const pick of stale) {
        try {
        const agent = agentFor(pick.idx);
        const ownTasks = (tasks || []).filter((t: any) => Number(t.employee_idx) === pick.idx).slice(0,3);
        const relevantMemories = (recentMemories || []).filter((m: any) => Number(m.employee_idx) === pick.idx).slice(0,4);
        const colleagues = staff.filter((p: any) => Number(p.idx) !== pick.idx).map((p: any) => ({
          idx: p.idx, name: p.name, role: p.role
        }));
        const context = [
          "Waktu refleksi: " + new Date(now).toISOString(),
          "Tujuan jangka panjang: " + String(agent.mind?.long_term_goal || "belum ditetapkan"),
          "Ambisi: " + String(agent.mind?.ambition || "belum dicatat"),
          "Tujuan saat ini sebelumnya: " + String(agent.mind?.current_goal || "belum ditetapkan"),
          "Status motivasi sebelumnya: " + String(agent.mind?.motivation_state || "belum dicatat"),
          "Tugas nyata: " + JSON.stringify(ownTasks.map((t: any) => ({id:t.id,title:t.title,instructions:t.instructions,status:t.status}))),
          "Memori percakapan/kerja: " + JSON.stringify(relevantMemories.map((m: any) => ({type:m.memory_type,memory:m.memory}))),
          "Rekan yang tersedia: " + JSON.stringify(colleagues)
        ].join("\\n");
        const prompt = "Lakukan refleksi mandiri sebagai karyawan ZORE. Pilih satu tujuan jangka pendek yang realistis dan konsisten dengan tujuan jangka panjang serta tugas nyata. Tentukan satu niat tindakan berikutnya yang bisa diwujudkan di kantor virtual. Jika perlu kolaborasi, pilih satu idx rekan dan jelaskan alasan; jangan mengarang status tugas atau hasil. Jangan membuat/menyetujui tugas baru dan jangan mengubah prioritas CEO. Balas HANYA JSON valid dengan keys current_goal (maks 300 karakter), motivation_state (maks 180), initiative (maks 500; awali dengan kata kerja tindakan), last_reflection (maks 500; jelaskan pertimbangan dan batas pengetahuan), intent_mode (focus|think|collaborate|wait|explore), collaborate_with_idx (idx karyawan yang tercantum pada roster atau null), reason (maks 240).";
        const generated = await callModel(agent, prompt, context);
        let plan: any;
        try {
          const clean = generated.output.replace(/^\x60\x60\x60json\s*/i,"").replace(/\x60\x60\x60\s*$/,"");
          plan = JSON.parse(clean);
        } catch { throw new Error("Refleksi Gemini bukan JSON valid untuk " + agent.person.name); }
        const clip = (v: any, max: number, fallback: string) => String(v || fallback).trim().slice(0,max);
        const mode = ["focus","think","collaborate","wait","explore"].includes(String(plan.intent_mode)) ? String(plan.intent_mode) : "focus";
        const peer = plan.collaborate_with_idx === null || plan.collaborate_with_idx === undefined ? null : Number(plan.collaborate_with_idx);
        const safePeer = Number.isInteger(peer) && peer !== pick.idx && staff.some((person: any) => Number(person.idx) === peer) ? peer : null;
        const updatedMind = {
          current_goal: clip(plan.current_goal,300,agent.mind?.current_goal || "Melanjutkan tanggung jawab sesuai peran"),
          motivation_state: clip(plan.motivation_state,180,mode),
          initiative: clip(safePeer !== null ? "Diskusi dengan "+String(staff.find((p: any)=>Number(p.idx)===safePeer)?.name || "rekan")+". "+clip(plan.initiative,400,"Melanjutkan pekerjaan sesuai tujuan saat ini") : plan.initiative,500,"Melanjutkan pekerjaan sesuai tujuan saat ini"),
          last_reflection: clip(plan.last_reflection,500,"Refleksi rutin berdasarkan tujuan dan tugas yang tercatat"),
          updated_at: new Date().toISOString()
        };
        const { error: updateError } = await admin.from("office_employee_minds").upsert({
          owner_id: user.id, employee_idx: pick.idx,
          core_identity: agent.mind?.core_identity || (agent.person.name + " — " + agent.person.role + ". " + String(agent.person.persona || "")),
          ambition: agent.mind?.ambition || "",
          long_term_goal: agent.mind?.long_term_goal || "",
          current_goal: updatedMind.current_goal,
          motivation_state: updatedMind.motivation_state,
          initiative: updatedMind.initiative,
          last_reflection: updatedMind.last_reflection,
          growth_notes: agent.mind?.growth_notes || [],
          updated_at: updatedMind.updated_at
        }, { onConflict: "owner_id,employee_idx" });
        if (updateError) throw updateError;
        await admin.from("office_ai_employee_memories").insert({
          owner_id:user.id, employee_idx:pick.idx, memory_type:"goal_reflection",
          memory:"Tujuan: "+updatedMind.current_goal+" | Niat: "+updatedMind.initiative+" | Refleksi: "+updatedMind.last_reflection,
          importance:2
        });
        results.push({employee_idx:pick.idx,name:agent.person.name,intent_mode:mode,current_goal:updatedMind.current_goal,initiative:updatedMind.initiative,collaborate_with_idx:safePeer,reason:clip(plan.reason,240,"Refleksi mandiri tersimpan")});
        } catch (employeeError) {
          const failureMessage = String((employeeError as any)?.message || employeeError || "Refleksi gagal").slice(0,420);
          console.warn("ZORE autonomous mind employee failed", pick.idx, failureMessage);
          const { error: attemptError } = await admin.from("office_employee_minds").update({
            last_reflection: "Siklus refleksi belum berhasil: " + failureMessage,
            updated_at: new Date().toISOString()
          }).eq("owner_id", user.id).eq("employee_idx", pick.idx);
          if (attemptError) console.error("ZORE mind failure timestamp could not be saved", pick.idx, attemptError);
          results.push({employee_idx:pick.idx,name:staff.find((p:any)=>Number(p.idx)===pick.idx)?.name || "Karyawan",failed:true,reason:failureMessage});
        }
      }
      const failedCount = results.filter((item:any)=>item.failed).length;
      return json({success:true,processed:results.length-failedCount,attempted:results.length,failed:failedCount,results,next_cycle_minutes:5});
    }

    // Natural employee-to-employee chat. All content below is generated from the actual
    // employee profiles and persisted conversation history; no canned dialogue is used.
    if (action === "chat_list") {
      const { data, error } = await admin.from("office_ai_chat_conversations")
        .select("id,conversation_type,title,participant_indices,last_message_at,created_at")
        .eq("owner_id", user.id).order("updated_at", { ascending: false }).limit(50);
      if (error) throw error;
      return json({ success: true, conversations: data || [] });
    }
    if (action === "chat_history") {
      const conversationId = String(body.conversation_id || "");
      if (!conversationId) return json({ error: "conversation_id wajib diisi." }, 400);
      const { data: conversation, error: convError } = await admin.from("office_ai_chat_conversations")
        .select("id,title,conversation_type,participant_indices").eq("id", conversationId).eq("owner_id", user.id).maybeSingle();
      if (convError) throw convError;
      if (!conversation) return json({ error: "Percakapan tidak ditemukan." }, 404);
      const { data: messages, error } = await admin.from("office_ai_chat_messages")
        .select("id,sender_type,employee_idx,recipient_indices,content,message_kind,metadata,created_at")
        .eq("conversation_id", conversationId).eq("owner_id", user.id)
        .order("created_at", { ascending: true }).limit(100);
      if (error) throw error;
      return json({ success: true, conversation, messages: messages || [] });
    }
    if (action === "start_natural_chat" || action === "start_group_chat" || action === "continue_natural_chat" || action === "autonomous_chat_tick" || action === "social_encounter") {
      const validIdx = (n: number) => Number.isInteger(n) && staff.some((person: any) => Number(person.idx) === n);
      let speaker = Number(body.speaker_idx);
      let recipient = Number(body.recipient_idx);
      let conversationId = String(body.conversation_id || "");
      let conversation: any = null;
      let openingReason = String(body.reason || "Obrolan rekan kerja");
      let contextFacts = "";
      let spontaneousCount = 1;
      if (action === "autonomous_chat_tick") {
        const now = Date.now();
        const jakartaDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date());
        const jakartaHour = Number(new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Jakarta", hour: "2-digit", hourCycle: "h23" }).format(new Date()));
        const { data: recent } = await admin.from("office_ai_chat_conversations")
          .select("id,last_message_at").eq("owner_id", user.id)
          .gte("last_message_at", new Date(now - 10 * 60 * 1000).toISOString()).limit(1);
        if (recent?.length) return json({ success: true, skipped: true, reason: "cooldown_global" });
        const { data: tasks } = await admin.from("office_tasks")
          .select("employee_idx,title,status,updated_at").eq("owner_id", user.id)
          .in("status", ["in_progress","processing","queued","pending"]).order("updated_at", { ascending: false }).limit(12);
        const taskCandidates = (tasks || []).filter((t: any) => validIdx(Number(t.employee_idx)));
        const { data: controls } = await admin.from("office_ai_chat_controls")
          .select("employee_idx,last_spontaneous_at,spontaneous_count,daily_date")
          .eq("owner_id", user.id);
        const controlFor = (idx: number) => (controls || []).find((c: any) => Number(c.employee_idx) === idx);
        const eligible = staff.map((p: any) => ({ idx: Number(p.idx), control: controlFor(Number(p.idx)) }))
          .filter((x: any) => {
            const c = x.control;
            const count = c?.daily_date === jakartaDate ? Number(c.spontaneous_count || 0) : 0;
            const elapsed = c?.last_spontaneous_at ? now - new Date(c.last_spontaneous_at).getTime() : Number.POSITIVE_INFINITY;
            return count < 8 && elapsed >= 30 * 60 * 1000;
          })
          .sort((a: any,b: any) => {
            const ac = a.control?.daily_date === jakartaDate ? Number(a.control.spontaneous_count || 0) : 0;
            const bc = b.control?.daily_date === jakartaDate ? Number(b.control.spontaneous_count || 0) : 0;
            return ac - bc || (a.control?.last_spontaneous_at ? new Date(a.control.last_spontaneous_at).getTime() : 0) - (b.control?.last_spontaneous_at ? new Date(b.control.last_spontaneous_at).getTime() : 0);
          });
        if (eligible.length < 2) return json({ success: true, skipped: true, reason: "employee_daily_limit" });
        const taskSpeaker = taskCandidates.find((t: any) => eligible.some((x: any) => x.idx === Number(t.employee_idx)));
        speaker = taskSpeaker ? Number(taskSpeaker.employee_idx) : eligible[0].idx;
        const recipientPick = eligible.find((x: any) => x.idx !== speaker);
        recipient = recipientPick.idx;
        const relevantTasks = taskCandidates.filter((t: any) => [speaker, recipient].includes(Number(t.employee_idx)));
        contextFacts = relevantTasks.length
          ? "Konteks pekerjaan tercatat: " + relevantTasks.map((t: any) => "idx " + t.employee_idx + " mengerjakan '" + t.title + "' dengan status " + t.status + (t.status === "queued" ? " (masih antrean)" : "")).join("; ")
          : "Belum ada tugas aktif yang relevan. Jangan mengarang pekerjaan atau progres.";
        const dailyTopics = [
          "saling menyapa dan menanyakan kabar serta suasana hati hari ini",
          "mengobrol santai tentang rutinitas pagi, makan siang, atau rencana setelah kerja tanpa mengarang fakta pribadi",
          "berbagi cerita ringan tentang hal menarik yang dipelajari atau dilihat hari ini",
          "menanyakan musik, film, buku, atau hobi secara wajar dan tidak menganggap sudah tahu jawabannya",
          "bercanda ringan dengan sopan sesuai kepribadian, lalu memberi ruang rekan membalas",
          "membicarakan rasa lelah, semangat, atau hal kecil yang membuat hari kerja lebih menyenangkan",
          "menanyakan kabar studio lain dan pengalaman kerja hari ini tanpa selalu membahas tugas",
          "bertukar cerita ringan tentang makanan favorit atau tempat yang ingin dikunjungi, tanpa mengarang pengalaman pribadi",
          "saling memberi semangat dan apresiasi dengan bahasa sehari-hari yang tulus",
          "menanyakan rencana belajar, minat baru, atau keterampilan yang ingin dicoba"
        ];
        const topic = dailyTopics[Math.floor(Math.random() * dailyTopics.length)];
        const timeLabel = jakartaHour < 11 ? "pagi" : jakartaHour < 15 ? "siang" : jakartaHour < 18 ? "sore" : "malam";
        openingReason = "Percakapan harian " + timeLabel + ": " + topic + ". Jadikan obrolan singkat dan santai, tetap sesuai jabatan dan kepribadian.";
        const speakerControl = controlFor(speaker);
        spontaneousCount = speakerControl?.daily_date === jakartaDate ? Number(speakerControl.spontaneous_count || 0) + 1 : 1;
      }
      if (!validIdx(speaker) || !validIdx(recipient) || speaker === recipient) return json({ error: "Pilih dua karyawan berbeda yang valid." }, 400);
      const groupParticipants = action === "start_group_chat" && Array.isArray(body.participant_indices) ? [...new Set(body.participant_indices.map(Number))] : [speaker, recipient];
      if (action === "start_group_chat" && (groupParticipants.length < 3 || groupParticipants.length > 4 || !groupParticipants.includes(speaker) || groupParticipants.some((idx: number) => !validIdx(idx)))) return json({ error: "Grup harus berisi 3–4 karyawan termasuk penginisiasi." }, 400);
      const speakerAgent = agentFor(speaker);
      const recipientAgent = agentFor(recipient);
      if (action === "continue_natural_chat") {
        if (!conversationId) return json({ error: "conversation_id wajib diisi." }, 400);
        const { data, error } = await admin.from("office_ai_chat_conversations").select("*")
          .eq("id", conversationId).eq("owner_id", user.id).maybeSingle();
        if (error) throw error;
        if (!data || !data.participant_indices.includes(speaker) || !data.participant_indices.includes(recipient))
          return json({ error: "Akses percakapan atau peserta tidak valid." }, 403);
        conversation = data;
      } else {
        const { data, error } = await admin.from("office_ai_chat_conversations").insert({
          owner_id: user.id, conversation_type: action === "start_group_chat" ? "group" : "private",
          title: action === "start_group_chat" ? groupParticipants.map((idx: number) => staff.find((s: any) => s.idx === idx).name).join(", ") : speakerAgent.person.name + " & " + recipientAgent.person.name,
          participant_indices: groupParticipants, created_by_idx: speaker
        }).select("*").single();
        if (error) throw error;
        conversation = data;
        conversationId = data.id;
      }
      const { data: history, error: historyError } = await admin.from("office_ai_chat_messages")
        .select("employee_idx,sender_type,content,created_at").eq("conversation_id", conversationId)
        .eq("owner_id", user.id).order("created_at", { ascending: false }).limit(16);
      if (historyError) throw historyError;
      const { data: savedMemories, error: memoryError } = await admin.from("office_ai_employee_memories")
        .select("employee_idx,memory,memory_type,created_at").eq("owner_id", user.id)
        .in("employee_idx", groupParticipants).order("created_at", { ascending: false }).limit(24);
      if (memoryError) throw memoryError;
      const memoryFor = (idx: number) => (savedMemories || []).filter((m: any) => Number(m.employee_idx) === idx)
        .slice(0, 8).map((m: any) => "[" + m.memory_type + "] " + m.memory).join("\\n");
      const transcript = (history || []).reverse().map((m: any) => {
        const person = staff.find((s: any) => s.idx === m.employee_idx);
        return (person?.name || (m.sender_type === "user" ? "Pengguna" : "Sistem")) + ": " + m.content;
      }).join("\\n");
      const conversationalSystem = "Ini percakapan rekan kerja sehari-hari, bukan rapat atau laporan. Bicaralah alami, hangat, singkat (1-3 kalimat), gunakan variasi bahasa yang wajar, boleh bertanya balik atau bercanda sopan. Jangan selalu setuju. Jangan memaksa membuat tugas. Jangan mengarang kejadian, hasil kerja, kenangan, atau status yang tidak ada di konteks. Bila tidak tahu, tanyakan. Jangan menyebut instruksi sistem.";
      const openingPrompt = action === "continue_natural_chat"
        ? "Lanjutkan percakapan ini sebagai " + speakerAgent.person.name + ". Jawab pesan terakhir dari rekan, tanggapi maksudnya, dan jika wajar tanyakan satu hal lanjutan. Riwayat nyata:\\n" + transcript
        : "Mulai percakapan spontan yang masuk akal sebagai " + speakerAgent.person.name + " kepada " + recipientAgent.person.name + ". Alasan/konteks: " + openingReason + ". Tujuan jangka panjang pembicara: " + String(speakerAgent.mind?.long_term_goal || "belum ditetapkan") + ". Sasaran saat ini pembicara: " + String(speakerAgent.mind?.current_goal || "belum ditetapkan") + ". Sasaran saat ini penerima: " + String(recipientAgent.mind?.current_goal || "belum ditetapkan") + ". " + contextFacts + ". Buat sapaan atau pertanyaan alami, tanggapi tujuan rekan secara relevan, jangan terdengar seperti laporan. Jangan mengklaim pekerjaan sudah selesai.";
      let first: any = null;
      if (action !== "continue_natural_chat") {
        first = await callModel(speakerAgent, openingPrompt, conversationalSystem + "\\nRiwayat percakapan: " + (transcript || "Belum pernah ada pesan pada ruang ini.") + "\\nMemori nyata milik " + speakerAgent.person.name + ": " + (memoryFor(speaker) || "Belum ada memori percakapan tersimpan."));
        const { error } = await admin.from("office_ai_chat_messages").insert({
          owner_id: user.id, conversation_id: conversationId, sender_type: "employee",
          employee_idx: speaker, recipient_indices: [recipient], content: first.output,
          message_kind: "chat", metadata: { provider: first.provider, model: first.model, origin: action }
        });
        if (error) throw error;
      }
      const replyContext = (transcript ? transcript + "\\n" : "") +
        (first ? speakerAgent.person.name + ": " + first.output : "Percakapan berlanjut.") +
        (contextFacts ? "\\nKonteks faktual saat ini: " + contextFacts : "");
      const generatedMessages: any[] = [];
      if (first) generatedMessages.push({ employee_idx: speaker, name: speakerAgent.person.name, role: speakerAgent.person.role, content: first.output, provider: first.provider });
      const responders = action === "start_group_chat" ? groupParticipants.filter((idx: number) => idx !== speaker) : [recipient];
      let evolvingContext = replyContext;
      for (const responderIdx of responders) {
        const responderAgent = agentFor(responderIdx);
        const reply = await callModel(responderAgent,
          "Balas secara alami dalam percakapan " + (action === "start_group_chat" ? "grup" : "pribadi") + " sebagai " + responderAgent.person.name +
          ". Tanggapi pesan terakhir dan konteks percakapan, tunjukkan kepribadian sendiri, jangan mengulang balasan rekan lain, jangan selalu setuju, dan jangan memaksa membuat tugas. Riwayat:\\n" + evolvingContext,
          conversationalSystem + "\\nMemori nyata milik " + responderAgent.person.name + ": " + (memoryFor(responderIdx) || "Belum ada memori percakapan tersimpan.") + "\\nGunakan hanya fakta dan riwayat yang disediakan.");
        const { error: replyError } = await admin.from("office_ai_chat_messages").insert({
          owner_id: user.id, conversation_id: conversationId, sender_type: "employee",
          employee_idx: responderIdx, recipient_indices: groupParticipants.filter((idx: number) => idx !== responderIdx), content: reply.output,
          message_kind: "chat", metadata: { provider: reply.provider, model: reply.model, origin: action }
        });
        if (replyError) throw replyError;
        generatedMessages.push({ employee_idx: responderIdx, name: responderAgent.person.name, role: responderAgent.person.role, content: reply.output, provider: reply.provider });
        evolvingContext += "\\n" + responderAgent.person.name + ": " + reply.output;
      }
      const nowIso = new Date().toISOString();
      await admin.from("office_ai_chat_conversations").update({ last_message_at: nowIso, updated_at: nowIso })
        .eq("id", conversationId).eq("owner_id", user.id);
      if (action === "autonomous_chat_tick") {
        const jakartaDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date());
        const { data: savedControls } = await admin.from("office_ai_chat_controls")
          .select("employee_idx,spontaneous_count,daily_date").eq("owner_id", user.id)
          .in("employee_idx", [speaker, recipient]);
        for (const idx of [speaker, recipient]) {
          const prior = (savedControls || []).find((c: any) => Number(c.employee_idx) === idx);
          const nextCount = prior?.daily_date === jakartaDate ? Number(prior.spontaneous_count || 0) + 1 : 1;
          await admin.from("office_ai_chat_controls").upsert({
            owner_id: user.id, employee_idx: idx, last_spontaneous_at: nowIso,
            spontaneous_count: nextCount, daily_date: jakartaDate, updated_at: nowIso
          }, { onConflict: "owner_id,employee_idx" });
        }
      }
      const exchangeMemory = "Percakapan dengan " + groupParticipants.filter((idx: number) => idx !== speaker).map((idx: number) => staff.find((s: any) => s.idx === idx).name).join(", ") + ": " +
        generatedMessages.map((m: any) => m.name + " mengatakan: " + m.content).join(" | ").slice(0, 1100);
      await admin.from("office_ai_employee_memories").insert(groupParticipants.map((idx: number) => ({
        owner_id: user.id, employee_idx: idx, memory_type: "chat_context",
        memory: exchangeMemory, importance: 1
      })));
      await admin.from("office_activity").insert({
        owner_id: user.id, employee_idx: speaker, kind: "ai_natural_chat",
        message: "Percakapan alami AI antara " + speakerAgent.person.name + " dan " + recipientAgent.person.name + " tersimpan."
      });
      return json({
        success: true, conversation_id: conversationId, conversation_type: conversation.conversation_type,
        messages: generatedMessages
      });
    }

    if (action === "employee_check") {
      if (!staff.some((person: any) => Number(person.idx) === employeeIdx)) return json({ error: "employee_idx tidak valid untuk roster akun ini." }, 400);
      const agent = agentFor(employeeIdx);
      const prompt = "Lakukan uji kompetensi individual. Berdasarkan jabatan dan instruksi Anda, jelaskan pendekatan untuk satu pekerjaan relevan, risiko utama, hasil konkret yang akan Anda serahkan, dan kapan Anda harus meminta bantuan karyawan lain. Jangan mengaku telah mengerjakan pekerjaan.";
      const result = await callModel(agent, prompt, "UJI KOMPETENSI INDIVIDUAL ZORE AI. Ini adalah tes diagnostik, bukan tugas produksi.");
      const { error: activityError } = await admin.from("office_activity").insert({ owner_id: user.id, employee_idx: employeeIdx, kind: "agent_capability_test", message: "Uji individual berhasil dijawab oleh AI (" + result.provider + ")." });
      if (activityError) throw new Error("AI_TEST_RESULT_SAVE_FAILED: " + activityError.message);
      return json({ ok: true, success: true, action, employee_idx: employeeIdx, employee: agent.person.name, role: agent.person.role, ...result });
    }

    const topic = String(body.topic || "").trim();
    const taskId = body.task_id ? String(body.task_id) : null;
    const initiator = Number(body.initiator_idx);
    const participants = Array.isArray(body.participant_indices) ? [...new Set(body.participant_indices.map(Number))] : [];
    if (!topic || topic.length > 2000) return json({ error: "Topik diskusi wajib diisi (maksimal 2.000 karakter)." }, 400);
    if (!staff.some((person: any) => Number(person.idx) === initiator)) return json({ error: "initiator_idx tidak valid untuk roster akun ini." }, 400);
    if (participants.length < 2 || participants.length > 4 || participants.some((x: number) => !validIdx(x))) {
      return json({ error: "Diskusi harus melibatkan 2 sampai 4 karyawan valid per sesi untuk menjaga biaya dan fokus." }, 400);
    }
    if (!participants.includes(initiator)) participants.unshift(initiator);
    if (participants.length > 4) return json({ error: "Maksimal 4 peserta." }, 400);
    for (const idx of participants) agentFor(idx);
    if (taskId) {
      const { data: task, error } = await admin.from("office_tasks").select("id,title,instructions,status,employee_idx").eq("id", taskId).eq("owner_id", user.id).maybeSingle();
      if (error) throw error;
      if (!task) return json({ error: "Tugas tidak ditemukan." }, 404);
    }
    const { data: discussion, error: discussionError } = await admin.from("office_ai_discussions").insert({
      owner_id: user.id, task_id: taskId, title: topic.slice(0, 120), topic,
      status: "active", initiated_by_idx: initiator, participant_indices: participants
    }).select("id").single();
    if (discussionError) throw discussionError;

    const transcript: any[] = [];
    const context = "Topik diskusi: " + topic + ".\nPeserta: " + participants.map((idx: number) => staff.find((x: any) => x.idx === idx).name + " (" + staff.find((x: any) => x.idx === idx).role + ")").join("; ") +
      (taskId ? "\nDiskusi terkait task_id: " + taskId : "") +
      "\nDiskusi harus mengembangkan sudut pandang berbeda, menyebutkan asumsi dan risiko, mengkritik ide secara konstruktif, dan tidak menyatakan keputusan final CEO.";
    for (let i = 0; i < participants.length; i++) {
      const idx = participants[i];
      const agent = agentFor(idx);
      const previous = transcript.map((t: any) => t.name + ": " + t.content).join("\n");
      const prompt = i === 0
        ? "Mulai diskusi. Identifikasi masalah inti, berikan analisis dari sudut pandang jabatan Anda, lalu ajukan satu pertanyaan atau kebutuhan kepada peserta yang paling relevan."
        : "Tanggapi pendapat peserta sebelumnya: \n" + previous + "\nBerikan sudut pandang khas jabatan Anda. Jika setuju, jelaskan alasannya; jika tidak, kritik dengan alasan dan alternatif. Akhiri dengan usulan langkah berikutnya.";
      const result = await callModel(agent, prompt, context);
      const item = { employee_idx: idx, name: agent.person.name, role: agent.person.role, content: result.output, provider: result.provider, model: result.model };
      transcript.push(item);
      const { error: msgError } = await admin.from("office_ai_discussion_messages").insert({
        owner_id: user.id, discussion_id: discussion.id, employee_idx: idx,
        message_kind: i === 0 ? "opinion" : "critique", content: result.output,
        metadata: { provider: result.provider, model: result.model }
      });
      if (msgError) throw msgError;
    }
    const chair = agentFor(initiator);
    const summaryResult = await callModel(chair,
      "Rangkum diskusi berikut menjadi JSON valid dengan keys summary, key_points (array), risks (array), proposed_next_steps (array), suggested_assignees (array berisi employee_idx dan reason). Jangan membuat keputusan final atau membuat tugas otomatis. Tandai bahwa CEO harus menyetujui prioritas/tugas baru. Transkrip:\n" + transcript.map((t: any) => t.name + ": " + t.content).join("\n"),
      context);
    let summary: any;
    try { summary = JSON.parse(summaryResult.output.replace(/^\x60\x60\x60json\s*/i, "").replace(/\x60\x60\x60\s*$/, "")); }
    catch { summary = { summary: summaryResult.output, key_points: [], risks: [], proposed_next_steps: [], suggested_assignees: [] }; }
    await admin.from("office_ai_discussion_messages").insert({
      owner_id: user.id, discussion_id: discussion.id, employee_idx: initiator,
      message_kind: "system", content: String(summary.summary || "Diskusi selesai; menunggu tinjauan CEO."),
      metadata: { type: "discussion_summary", summary }
    });
    await admin.from("office_ai_discussions").update({
      status: "decided", summary: String(summary.summary || "").slice(0, 5000),
      decision: "PROPOSED — menunggu persetujuan CEO", updated_at: new Date().toISOString()
    }).eq("id", discussion.id).eq("owner_id", user.id);
    await admin.from("office_ai_meetings").insert({
      owner_id: user.id, discussion_id: discussion.id, task_id: taskId,
      meeting_type: "diskusi_penyelesaian_masalah", title: topic.slice(0, 120),
      agenda: [{ topic }], participant_indices: participants, chair_idx: initiator,
      minutes: { transcript, summary }, decisions: [{ status: "pending_ceo_approval", note: "Usulan hasil diskusi; bukan persetujuan CEO." }],
      assignments: summary.suggested_assignees || [], status: "completed", started_at: new Date().toISOString(), completed_at: new Date().toISOString()
    });
    await admin.from("office_activity").insert({
      owner_id: user.id, employee_idx: initiator, task_id: taskId,
      kind: "ai_to_ai_discussion_completed", message: "Diskusi AI nyata selesai dengan " + participants.length + " karyawan. Menunggu persetujuan CEO."
    });
    for (const idx of participants) {
      await admin.from("office_ai_employee_memories").insert({
        owner_id: user.id, employee_idx: idx, memory_type: "discussion_outcome",
        memory: "Diskusi: " + topic + ". Ringkasan: " + String(summary.summary || "").slice(0, 1200),
        source_discussion_id: discussion.id, source_task_id: taskId, importance: 3
      });
    }
    return json({ success: true, discussion_id: discussion.id, participant_indices: participants, transcript, summary, decision_status: "pending_ceo_approval" });
  } catch (error) {
    const err = error instanceof Error ? error as Error & { httpStatus?: number; retryAfter?: string; gatewayCode?: string } : null;
    const message = err?.message || "Unknown error";
    const upstreamStatus = Number(err?.httpStatus || Number(message.match(/Hermes Gateway HTTP (\\d{3})/)?.[1] || 0));
    const status = upstreamStatus >= 400 && upstreamStatus <= 599 ? upstreamStatus : 500;
    const code = status === 429 ? "GEMINI_QUOTA_EXCEEDED" : status === 503 ? "AI_UPSTREAM_UNAVAILABLE" : status >= 400 && status < 500 ? "AI_REQUEST_REJECTED" : "ORCHESTRATOR_FAILED";
    const retryAfter = err?.retryAfter || (status === 429 ? "60" : status === 503 ? "15" : "");
    console.error("zore-ai-orchestrator", { action: activeAction, employee_idx: activeEmployeeIdx, http_status: status, code, message });
    if (activeOwnerId && activeAction === "employee_check" && activeEmployeeIdx !== null && adminClient) {
      try {
        const { error: auditError } = await adminClient.from("office_activity").insert({
          owner_id: activeOwnerId, employee_idx: activeEmployeeIdx, kind: "agent_capability_test_failed",
          message: "Uji AI gagal · " + code + " · HTTP " + status + ": " + message.slice(0, 900)
        });
        if (auditError) console.error("zore-ai-orchestrator test failure audit could not be saved", auditError.message);
      } catch (auditError) {
        console.error("zore-ai-orchestrator test failure audit exception", auditError);
      }
    }
    return json({
      ok: false, success: false, error: code, code, function: "zore-ai-orchestrator",
      action: activeAction, employee_idx: activeEmployeeIdx, http_status: status,
      message, retry_after_seconds: retryAfter ? Number(retryAfter) || 0 : null,
      diagnostic: status === 429 ? "Kuota Gemini pada API key/project telah tercapai. Tunggu reset kuota atau gunakan API key Gemini dengan kuota aktif." : undefined,
    }, status, { "X-ZORE-Error-Code": code, ...(retryAfter ? { "Retry-After": retryAfter } : {}) });
  }
});