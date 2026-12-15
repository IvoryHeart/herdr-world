/**
 * The iroh native library World loads for direct connections (openspec
 * share-world, D18): one pinned release, one file per platform, each with the
 * npm tarball's sha512 (its `integrity`) and the file's own sha256. World never
 * bundles iroh; it downloads the tarball below, checks both digests and loads
 * nothing else. A platform missing here has no build: darwin-x64 (Intel Macs)
 * and Linux on musl say so and offer no install.
 */

import { DIRECT_NET_VERSION } from "../../../../shared/shareNet";

export type IrohPin = {
  /** npm's platform suffix, as in `@number0/iroh-<platform>`. */
  platform: string;
  /** The file inside the tarball's `package/` folder. */
  file: string;
  /** The tarball's npm integrity value. */
  sha512: string;
  /** The `.node` file's SHA-256, lowercase hex. */
  sha256: string;
};

const PINS: readonly IrohPin[] = [
  {
    platform: "darwin-arm64",
    file: "iroh.darwin-arm64.node",
    sha512:
      "sha512-91oxmPrYiCnU0APp/Ky0mgNOxaIukQDFUvxth32TDq38vJs0lDX9ppAsWrkCA+4A/kJnAt1hc7YhIKcIGD3xOA==",
    sha256: "783456bdd5f832c87cfecf2480fa26e3ff93dc8b12b9c6d49a89ea1b1f57011a",
  },
  {
    platform: "linux-x64-gnu",
    file: "iroh.linux-x64-gnu.node",
    sha512:
      "sha512-SkZUe/dqv7J1kY3Af0Cu07ldfdstEDOz6F3yIKwMw/EpabhaE3fvdDbiDQoiMxbwgIiJMspChHRMZeC88Td3QQ==",
    sha256: "1e9b0d1e232cf9da97be873c98fdf0be02e9593ef1481a7170ac125db28290c4",
  },
  {
    platform: "linux-arm64-gnu",
    file: "iroh.linux-arm64-gnu.node",
    sha512:
      "sha512-LEenFEMMWLnlyFy8++cYq+s7/nibFgFzs1kGDk7WvFDyxT3U2z0W0+hjENzDiS1iCtH8+zesdDdFxuQtxjJHYg==",
    sha256: "c54c3d2c3dbee743a9b2180f32f83d2f0926ce30ccc9e5448dbd2c43ab8b3244",
  },
  {
    platform: "win32-x64-msvc",
    file: "iroh.win32-x64-msvc.node",
    sha512:
      "sha512-3ltCadoaZzrRM9OmPcfwPpqwF/DBXlzhwsOIXITtpFEFfRISgvbqyhmMCaiumpyXxFeGTCfpwvUJ40i+sE0sVQ==",
    sha256: "59593dad674eab78bc745d9be4ef90f09e16e83e8b29c3ee65f07526ff2da9b6",
  },
  {
    platform: "win32-arm64-msvc",
    file: "iroh.win32-arm64-msvc.node",
    sha512:
      "sha512-2srn9OquRffLD1bQiCDRLr3T1yxmc9xc3k4oLgEMWU+lZnaMONRS2r46cTXN1b/bGsSc82TjGCO/urauXZjQcQ==",
    sha256: "f67fad06574b2872bff4132d39062df88628e9f5a4ac43fff7f2f16111cf510a",
  },
];

/** The C library a Linux computer runs on; null elsewhere or when unknown. */
export type Libc = "gnu" | "musl" | null;

/** This computer's pin, or null when iroh has no build for it. */
export function irohPin(
  platform: string,
  arch: string,
  libc: Libc,
): IrohPin | null {
  const key =
    platform === "darwin"
      ? `darwin-${arch}`
      : platform === "linux"
        ? libc === "gnu"
          ? `linux-${arch}-gnu`
          : null
        : platform === "win32"
          ? `win32-${arch}-msvc`
          : null;
  return PINS.find((pin) => pin.platform === key) ?? null;
}

/** The pinned tarball on the npm registry, always over HTTPS. */
export const irohTarballUrl = (pin: IrohPin) =>
  `https://registry.npmjs.org/@number0/iroh-${pin.platform}/-/iroh-${pin.platform}-${DIRECT_NET_VERSION}.tgz`;

/** The folder under World's data folder that holds the file. */
export const IROH_LIB_FOLDER = `lib/iroh-${DIRECT_NET_VERSION}`;

/** Every pin, for the install scripts' consistency test. @internal */
export const irohPins = () => PINS;
