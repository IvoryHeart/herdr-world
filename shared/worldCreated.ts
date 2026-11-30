/**
 * What a World creation or launch made (openspec world-one-object 11.2):
 * IDs on the connection and runtime generation that made them, so a view
 * opens or names that terminal there and never on another connection.
 */
export type WorldCreated = {
  connection_id: string;
  connection_generation: number;
  workspace_id?: string;
  tab_id?: string;
  pane_id?: string;
  terminal_id?: string;
};
