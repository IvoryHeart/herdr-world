import { expect, test } from "bun:test";
import { islesSoftwareRenderer } from "./probe";

test("software rasterizers fail the probe by name, GPUs pass", () => {
  for (const name of [
    "ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)",
    "Google SwiftShader",
    "llvmpipe (LLVM 15.0.7, 256 bits)",
    "Mesa softpipe",
    "ANGLE (Mesa, lavapipe, Vulkan 1.3)",
    "ANGLE (Microsoft, Microsoft Basic Render Driver Direct3D11 vs_5_0 ps_5_0)",
  ])
    expect(islesSoftwareRenderer(name)).toBe(true);
  for (const name of [
    "ANGLE (AMD, Vulkan 1.4 (AMD Radeon Graphics (RADV)), radv)",
    "ANGLE (Apple, ANGLE Metal Renderer: Apple M2, Unspecified Version)",
    "ANGLE (Intel, Intel(R) UHD Graphics 620 Direct3D11 vs_5_0 ps_5_0, D3D11)",
    "ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11 vs_5_0 ps_5_0, D3D11)",
  ])
    expect(islesSoftwareRenderer(name)).toBe(false);
});
