const ROOT_FIELDS = ["toast", "terminal_menu", "link_handlers"];

function mentions(value, name) {
  if (Array.isArray(value)) return value.some((item) => mentions(item, name));
  if (!value || typeof value !== "object") return false;
  if (value.mod === name || value.header === name) return true;
  return Object.values(value).some((item) => mentions(item, name));
}

export function referencesModule(layout, name) {
  return mentions(layout, name) || ROOT_FIELDS.some((field) => [layout[field]].flat().includes(name));
}
