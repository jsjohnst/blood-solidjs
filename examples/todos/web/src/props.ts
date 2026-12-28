// Written by the server from its Blood types. Do not edit.

export type TodosProps = {
  "todos": Array<{
    "id": number;
    "title": string;
    "done": boolean;
  }>;
  /** Why the last title was refused. */
  "error": string | null;
};

export type AboutProps = {
  "blood": string;
};
