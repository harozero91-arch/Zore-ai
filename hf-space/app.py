import os
import random

import gradio as gr
import spaces
import torch
from diffusers import FluxPipeline

MODEL_ID = "black-forest-labs/FLUX.1-schnell"

# ZeroGPU expects model placement at module scope; the actual GPU is allocated
# when a decorated function runs.
pipe = FluxPipeline.from_pretrained(
    MODEL_ID,
    torch_dtype=torch.bfloat16,
)
pipe.to("cuda")


@spaces.GPU(duration=120)
def generate_image(prompt: str, seed: int):
    prompt = (prompt or "").strip()
    if not prompt:
        raise gr.Error("Masukkan deskripsi gambar terlebih dahulu.")
    if len(prompt) > 1200:
        raise gr.Error("Prompt maksimal 1.200 karakter.")

    actual_seed = int(seed) if seed and int(seed) >= 0 else random.randint(0, 2**31 - 1)
    generator = torch.Generator(device="cuda").manual_seed(actual_seed)

    result = pipe(
        prompt=prompt,
        num_inference_steps=4,
        guidance_scale=0.0,
        max_sequence_length=256,
        generator=generator,
    )
    return result.images[0], f"Berhasil dibuat · seed {actual_seed}"


with gr.Blocks(title="ZORE AI — FLUX Studio", theme=gr.themes.Soft()) as demo:
    gr.Markdown(
        "# 🎨 ZORE AI — FLUX Studio\n"
        "Eksperimen pembuatan aset visual dengan FLUX.1-schnell di Hugging Face ZeroGPU. "
        "Kuota GPU gratis terbatas dan antrean dapat terjadi."
    )
    prompt = gr.Textbox(
        label="Deskripsi gambar",
        placeholder="Contoh: karakter robot biru ramah, gaya animasi 3D, pencahayaan sinematik...",
        lines=4,
        max_lines=8,
    )
    seed = gr.Number(label="Seed (-1 = acak)", value=-1, precision=0)
    run = gr.Button("Buat gambar", variant="primary")
    output = gr.Image(label="Hasil visual", type="pil")
    status = gr.Textbox(label="Status", interactive=False)
    run.click(generate_image, inputs=[prompt, seed], outputs=[output, status], api_name="generate")

    gr.Markdown(
        "---\n"
        "Gunakan hasil sebagai konsep/storyboard; periksa lisensi model dan hak penggunaan aset "
        "sebelum publikasi atau penggunaan komersial."
    )

if __name__ == "__main__":
    demo.queue(max_size=8).launch()
