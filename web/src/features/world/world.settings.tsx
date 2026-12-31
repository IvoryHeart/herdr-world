import { Gauge } from "lucide-react";
import { defineSettings } from "../../settings/registry";
import {
  type IslesQualityChoice,
  islesAutoLabel,
  islesQualityChoice,
  setIslesQualityChoice,
  subscribeIslesQuality,
} from "../../world/isles/visualQuality";

/** The World view's Visual quality (world-view design D2), per browser. */
defineSettings("world-view", [
  {
    kind: "setting",
    id: "appearance.visual-quality",
    category: "appearance",
    title: "Visual quality",
    description:
      "The World view's bloom, shadows and sharpness. Auto lowers it on phones and slow graphics",
    words: ["3D", "graphics", "performance", "bloom", "shadows", "world view"],
    icon: <Gauge size={15} />,
    scope: "browser",
    subscribe: subscribeIslesQuality,
    control: {
      type: "choice",
      options: [
        {
          value: "auto",
          // "Auto (Low)" once Auto has dropped for this page load.
          get label() {
            return islesAutoLabel();
          },
          words: ["automatic", "default"],
        },
        { value: "high", label: "High", words: ["best", "bloom"] },
        { value: "low", label: "Low", words: ["fast", "battery", "laptop"] },
      ],
      get: () => islesQualityChoice(),
      set: (_host, value) => setIslesQualityChoice(value as IslesQualityChoice),
    },
  },
]);
