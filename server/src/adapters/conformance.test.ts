import { adapterConformance } from "./testing/conformance";
import { herdrFixture, syntheticFixture } from "./testing/fixtures";
import { tmuxFixture } from "../tmux/testing/conformance";

adapterConformance("Herdr", herdrFixture);
adapterConformance("Synthetic", syntheticFixture);
adapterConformance("tmux", tmuxFixture);
