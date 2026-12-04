// A `::::journey` as a numbered step timeline. The bundle's `journey-step` and
// the site's `<JourneyStep>` both hold the step's heading, then its body.
import { Children, cloneElement, isValidElement, type ReactElement, type ReactNode } from "react";

interface JourneyStepProps {
  /** Set by `Journey`: the 1-based position in the timeline. */
  index?: number;
  /** Set by `Journey`: the last step drops its bottom padding. */
  last?: boolean;
  children?: ReactNode;
}

function withClass(node: ReactNode, className: string): ReactNode {
  if (!isValidElement<{ className?: string }>(node)) return node;
  const own = node.props.className;
  return cloneElement(node, { className: own ? `${own} ${className}` : className });
}

export function JourneyStep({ index = 1, last = false, children }: JourneyStepProps) {
  // Whitespace text between the bundle's elements isn't content.
  const [title, ...body] = Children.toArray(children).filter(
    (c) => !(typeof c === "string" && !c.trim()),
  );
  return (
    <li className="jr-step cv-journey-step" data-last={last || undefined}>
      <span className="jr-bubble" aria-hidden="true">
        {index}
      </span>
      {withClass(title, "jr-title")}
      {body.length > 0 && <div className="jr-body">{body}</div>}
    </li>
  );
}

export function Journey({ children }: { children?: ReactNode }) {
  const steps = Children.toArray(children).filter(
    isValidElement,
  ) as ReactElement<JourneyStepProps>[];
  return (
    <ol className="jr cv-journey">
      {steps.map((step, i) =>
        cloneElement(step, { index: i + 1, last: i === steps.length - 1, key: step.key ?? i }),
      )}
    </ol>
  );
}
