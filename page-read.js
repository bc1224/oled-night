// A form answers with its field instead of its own property when a field has
// that property's name: `form.id` is an input on a page with <input name="id">.
// Shop and booking forms use names such as id, style and children, and an
// extension's own world sees the same. These readers always answer for the
// element itself.
(function (scope) {
  "use strict";

  const own = (holder, name) => {
    let read;
    return form => (read ||= Object.getOwnPropertyDescriptor(scope[holder].prototype, name).get).call(form);
  };
  const id = own("Element", "id"), className = own("Element", "className"), style = own("HTMLElement", "style"),
    children = own("Element", "children"), childCount = own("Element", "childElementCount"), childNodes = own("Node", "childNodes"),
    firstChild = own("Element", "firstElementChild"), parent = own("Node", "parentElement"), text = own("Node", "textContent");
  const isForm = node => node.localName === "form";

  // Each property is read by name on purpose: whole-page readings run these
  // for every element, and one shared lookup by variable name is far slower.
  scope.OledNightRead = {
    idOf: node => isForm(node) ? id(node) : node.id,
    classOf: node => isForm(node) ? className(node) : node.className,
    styleOf: node => isForm(node) ? style(node) : node.style,
    childrenOf: node => isForm(node) ? children(node) : node.children,
    childCountOf: node => isForm(node) ? childCount(node) : node.childElementCount,
    childNodesOf: node => isForm(node) ? childNodes(node) : node.childNodes,
    firstChildOf: node => isForm(node) ? firstChild(node) : node.firstElementChild,
    parentOf: node => isForm(node) ? parent(node) : node.parentElement,
    textOf: node => isForm(node) ? text(node) : node.textContent
  };
})(globalThis);
