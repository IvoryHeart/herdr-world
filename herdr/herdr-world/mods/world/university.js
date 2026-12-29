// World's University: the saved agents you launch from, and on every host the
// harnesses ready to hire, with the skills and servers they have there.
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { C, COLOURS, list, plural } from "./colours.js";
import { LS, harness, hostName, onePerHost } from "./facts.js";
import { feed, state } from "./feeds.js";
import {
  counter,
  dot,
  floor,
  hall,
  heading,
  link,
  person,
  quiet,
} from "./kit.js";
import { button, openInWorld } from "./world.js";

const HARNESSES = feed(["harnesses", "--json"], 120_000, (reply) =>
  Array.isArray(reply.result?.hosts),
);
const PROFILES = feed(["profiles", "--json"], 60_000, (reply) =>
  Array.isArray(reply.result?.profiles),
);
const SKILLS = 6;

/** A host's harnesses: those installed there, and the names of the rest. */
export function college(host) {
  const all = list(host.harnesses);
  return {
    connection: host.connection_id,
    installed: all.filter((one) => one.state !== "not-installed"),
    missing: all.filter((one) => one.state === "not-installed"),
  };
}

export class University {
  all = {};

  feeds() {
    return [LS, HARNESSES, PROFILES];
  }

  render() {
    return hall(
      {
        name: "UNIVERSITY",
        place: "university",
        wall: ["band-university", 368, 40],
        ground: "#2a2019",
        needs: [HARNESSES, PROFILES],
        feeds: this.feeds(),
      },
      (hosts, saved) => {
        const { profiles } = saved.result;
        return v_flex()
          .size_full()
          .child(
            counter(
              div()
                .flex_1()
                .text_size(13)
                .child(plural(profiles.length, "saved agent")),
              button("hire", "Hire or teach in World", (cx) => {
                if (!state.example) openInWorld(["view", "town"], cx);
              }),
            ),
          )
          .child(
            div()
              .flex_1()
              .min_h(0)
              .child(
                floor("university-floor", [
                  heading("Hiring hall", "saved agents, ready to start"),
                  profiles.length
                    ? h_flex()
                        .flex_none()
                        .w_full()
                        .flex_wrap()
                        .gap(10)
                        .children(profiles.map((one) => this.graduate(one)))
                    : quiet("No saved agents yet."),
                  ...onePerHost(
                    "university",
                    hosts.result.hosts,
                    (one) => one.connection_id,
                  )
                    .map(college)
                    .flatMap((one) => this.floorOf(one)),
                ]),
              ),
          );
      },
    );
  }

  graduate(one) {
    const colour = COLOURS[one.color] ?? C.brass;
    return h_flex()
      .id(`graduate-${one.id}`)
      .flex_none()
      .w(270)
      .h(66)
      .px(10)
      .gap(10)
      .items_center()
      .rounded(3)
      .bg("#e4d9c2")
      .border(2)
      .border_color(colour)
      .when(list(one.skills).length > 0, (el) =>
        el.tooltip(`Skills: ${one.skills.join(", ")}`),
      )
      .child(person({ look: one.look, identity: one.id }, "stand", 20))
      .child(
        v_flex()
          .flex_1()
          .min_w(0)
          .child(
            div()
              .truncate()
              .text_size(13)
              .font_semibold()
              .text_color(C.ink)
              .child(one.name),
          )
          .child(
            div()
              .truncate()
              .text_size(12)
              .text_color(C.inkDim)
              .child(
                [harness(one.harness).name, one.model, one.effort]
                  .filter(Boolean)
                  .join(", "),
              ),
          ),
      );
  }

  floorOf({ connection, installed, missing }) {
    return [
      heading(hostName(connection) || "This host", "its colleges"),
      h_flex()
        .flex_none()
        .w_full()
        .flex_wrap()
        .items_start()
        .gap(10)
        .children(installed.map((one) => this.collegeOf(connection, one))),
      missing.length
        ? quiet(
            `Not installed: ${missing.map((one) => harness(one.harness).name).join(", ")}`,
          )
        : null,
    ];
  }

  collegeOf(connection, one) {
    const { name, colour } = harness(one.harness);
    const key = `${connection}-${one.harness}`;
    const skills = list(one.skills);
    const servers = list(one.servers);
    const shown = this.all[key] ? skills : skills.slice(0, SKILLS);
    const ready = one.state === "ready";
    return v_flex()
      .id(`college-${key}`)
      .flex_none()
      .w(270)
      .p(12)
      .gap(6)
      .rounded(3)
      .bg("#3a2b20")
      .border(2)
      .border_color(colour)
      .child(
        h_flex()
          .gap(8)
          .items_center()
          .child(dot(ready ? C.working : C.brass))
          .child(
            div()
              .flex_1()
              .min_w(0)
              .truncate()
              .text_size(14)
              .font_semibold()
              .text_color(C.cream)
              .child(name),
          )
          .child(
            div()
              .text_size(12)
              .text_color(ready ? C.working : C.gold)
              .child(String(one.state).replaceAll("-", " ")),
          ),
      )
      .child(
        div()
          .text_size(12)
          .text_color(C.dim)
          .child(
            `${plural(skills.length, "skill")}, ${plural(servers.length, "MCP server")}`,
          ),
      )
      .when(shown.length > 0, (el) =>
        el.child(
          h_flex()
            .w_full()
            .flex_wrap()
            .gap(4)
            .children(
              shown.map((skill) =>
                div()
                  .max_w_full()
                  .truncate()
                  .px(6)
                  .py(2)
                  .rounded(2)
                  .bg("#241a13")
                  .text_size(11)
                  .text_color(C.paperDim)
                  .child(skill.name),
              ),
            ),
        ),
      )
      .when(skills.length > SKILLS, (el) =>
        el.child(
          link(
            `skills-${key}`,
            this.all[key] ? "Show fewer" : `Show all ${skills.length}`,
            (cx) => {
              this.all = { ...this.all, [key]: !this.all[key] };
              cx.notify();
            },
          ),
        ),
      );
  }
}
