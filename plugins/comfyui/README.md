# ComfyUI

Follows one or two [ComfyUI](https://github.com/comfyanonymous/ComfyUI) servers on the Edge: what each one is rendering and how far it has got, its queue, the sampler's preview as the image forms, the last image it saved, and its GPU. GPU load and memory come from [Dashledge Host Helper](https://github.com/dgruhin-hrizn/dashledge-helper), a small read-only service, on the machine each server runs on.

## What it shows

Each server has a card:
- **The heading:** the connection's name (else the server's host), its address, and **Idle**, **Rendering**, **Offline** or **Connecting**. A ring shows the GPU's load when one is known.
- **The job:** the node that's running and its step, such as *Node step 18 of 30*, with a progress track. With nothing queued it says **Ready to render**. When the GPU is busy with work outside the queue, it says so.
- **The image:** the sampler's live preview while a job runs, else the latest image the server saved, else ComfyUI's workflow drawing. Either can show at once, wait for a tap, or stay hidden (see *Settings*). A revealed image hides again after 15 seconds.
- **The hardware:** on Apple silicon, the chip and its GPU cores, the macOS and Metal versions, and unified and GPU memory. On NVIDIA, AMD and Intel, the GPU's model, its backend (CUDA, ROCm, XPU), VRAM, and the host's RAM. With Host Helper, also its temperature and power where the GPU reports them.
- **View queue:** how many jobs wait. Tap it for the running job, the queued ones and the recent ones.

Tap a card's heading to give that server the whole placement; tap **‹ Servers** to go back.

The view changes with the section's size. The full Edge and wide sections show the image, the job and the hardware side by side. Taller sections stack them. A short band shows only the job and the queue. The smallest sections keep each server's name, state and step.

**GPU load** comes from the Host Helper on the server's machine, read every 3 seconds. Without one, the ring uses the [Crystools](https://github.com/crystian/ComfyUI-Crystools) monitor when that node is installed in ComfyUI. With neither, the card says **Pair Dashledge Host Helper on this machine for GPU load** and links to the helper's guide. A helper that no longer answers turns the ring off after 15 seconds and offers **Retry**.

The design follows ComfyUI's own interface: its dark ink and plum surfaces, the canvas grey, its yellow for activity and coral for errors, and its light theme's greys. See *Credits*.

## Connecting

Add a connection for each ComfyUI server, and one for each machine's Host Helper. Each placement takes up to eight connections; it shows the first two servers.

### A ComfyUI server

1. Enter the address you open ComfyUI at, usually `http://…:8188`. If ComfyUI runs on another machine, start it with `--listen`.
2. For live previews, start ComfyUI with `--preview-method auto`.
3. To see jobs queued from ComfyUI's own page, and an Apple silicon chip by name, install the [Dashledge observer](https://github.com/dgruhin-hrizn/dashledge/releases/latest/download/dashledge-comfyui-observer.zip) into ComfyUI's `custom_nodes` folder and restart ComfyUI. The form gives the command.
4. Leave **Bearer token** empty unless a proxy in front of ComfyUI asks for one.

**Test** reads `queue` and `system_stats`.

### Host Helper, for GPU load

1. Install Host Helper on the machine ComfyUI runs on, from its [releases](https://github.com/dgruhin-hrizn/dashledge-helper/releases): the `.pkg` on a Mac, the `.deb` or `.rpm` on Linux.
2. On that machine, run `sudo dashledge-helper pair --name "Dashledge ComfyUI"`. It prints a pairing code, one line starting with `dlh1.`.
3. Add a ComfyUI connection of the type **Host Helper (GPU load)** and paste the code under **Pairing code**. It fills in the address, the token and the CA certificate.

**Test** reads `v1/gpu`. Each helper connection belongs to this plugin: a machine paired for the System plugin needs pairing again here, with its own token. To revoke it, run `dashledge-helper revoke "Dashledge ComfyUI"` on the machine.

The view matches a helper to a server by host: the same address, the same machine's loopback, or the same host name (`studio.local` and a helper that reports `Studio`). Where none matches, pick the helper in the placement's settings.

## Settings

| Setting | Choices |
| --- | --- |
| **Image while generating** | **Show** (the default), **Tap to reveal** or **Hide** the sampler's live preview. |
| **Finished image** | **Show**, **Tap to reveal** (the default) or **Hide** the latest saved image. |
| **GPU load for the first server**, **… second server** | **Automatic** (the default): the helper on the same machine. **None**, or one of the placement's Host Helper connections. |
| **Appearance** | **Automatic** (the default) follows Dashledge's light or dark theme; or always **Light** or **Dark**. |

## Grants

| Grant | Why |
| --- | --- |
| Connections, with an optional token sent as `Authorization: Bearer …` | To read each ComfyUI server and each Host Helper. Dashledge adds the token, and checks a helper's certificate; the plugin never sees either. |
| `stream` `ws` | The view's own socket to a server, for the sampler's live preview frames. |
| `images` `view?type=output` | The latest image a server saved, as a small JPEG preview. Only output images, never inputs or temporary files. |
| `links` `https://github.com` | **Pair Dashledge Host Helper** opens the helper's guide. |
| `settings`, `settings.choices` | The choices above, and the list of this placement's helpers for the GPU choices. |
| `ui` | Dashledge's kit, for its buttons, states and sizing. |
| Connector | Polls each server and helper, follows each server's socket for progress, and keeps the last reading across a restart. It reaches only the placement's connections: no other host. |

The connector makes these requests:

| Connection | Route | For | How often |
| --- | --- | --- | --- |
| ComfyUI | `queue` | Running and queued jobs | every 3 s while rendering, else 8 s; after a failure 5 s, 10 s … up to 30 s |
| ComfyUI | `system_stats` | Devices, RAM, PyTorch and ComfyUI versions | every 30 s |
| ComfyUI | `history?max_items=8` | Recent jobs and the latest image | every 30 s, and when a job ends |
| ComfyUI | `dashledge/device` | The Apple silicon chip, from the observer | on Apple silicon only; every 5 min until it answers |
| ComfyUI | `ws` (socket) | Which node runs, its step, and Crystools' GPU load | kept open; reopened after a failure |
| Host Helper | `v1/health` | The helper's API version, which must be 1 | at start, and after a failure |
| Host Helper | `v1/gpu` | GPU load, memory, temperature and power | every 3 s |
| Host Helper | `v1/system` | The machine's host name, to match it to a server | every 5 min |

## Moving from the bundled widget

This plugin replaces Dashledge's bundled ComfyUI widget.
- **Placements** keep their **Image while generating** and **Finished image** choices, and their ComfyUI connections, which become the **ComfyUI server** type.
- **GPU load over SSH is gone.** The bundled widget read `nvidia-smi` over SSH, and for a ComfyUI in a Proxmox guest, it used the guest targets saved on the Proxmox connection (`gpuGuests`). Those settings don't move. Install and pair Host Helper on each machine that renders instead: on the guest itself when ComfyUI runs in a VM with the GPU passed through.
- Apple silicon still reads its chip from the observer node; Host Helper adds its live GPU load.

## Light and dark

ComfyUI has both, and so does this plugin, each with its own colours. **Appearance** picks one, or follows Dashledge.

## Tests

`tests/comfyui.test.mjs` runs the connector against replies recorded from ComfyUI 0.47.3 on Apple silicon with the observer, and from Host Helper on a Mac. `scripts/record-comfyui.sh` records them and strips prompts, workflows, file paths and client ids. The NVIDIA helper reply is built from a real `nvidia-smi` reading of an RTX 5080. See `tests/comfyui/README.md`.

## Credits

The colours are ComfyUI's, taken from its frontend's published design tokens (`comfyui-frontend-package` 1.59.15); `view/style.css` lists each. The type is the system font, as in ComfyUI. The ComfyUI logo (`icon.svg`, `view/comfy-icon.svg`), the NVIDIA wordmark (`view/nvidia.svg`, and `view/nvidia-light.svg` with dark text for light mode), the CUDA badge (`view/cuda.jpg`) and the Apple mark (a character Apple's fonts draw, shown only on a Mac) are carried over from Dashledge's bundled ComfyUI widget, and are trademarks of Comfy Org, NVIDIA and Apple. The workflow drawing is the plugin's own. This plugin is not made by or affiliated with Comfy Org, the ComfyUI project, NVIDIA or Apple.

## Changes

- **1.0.2:** The bundled widget's logos are back: ComfyUI's logo in the header and the Plugin Directory, NVIDIA's wordmark and the CUDA badge on an NVIDIA GPU, and Apple's mark on Apple silicon (on a Mac; elsewhere the panel says Apple).
- **1.0.1:** The GPU's runtime line (device, allocator, Torch, temperature, power) stays on one line and ends
  with an ellipsis when it doesn't fit, so it no longer pushes the Host RAM row out of the card.
- **1.0.0:** First release, replacing Dashledge's bundled ComfyUI widget. GPU load now comes from Dashledge Host Helper,
  paired as its own connection, instead of SSH; up to two servers, live previews, the latest image, light and dark.
