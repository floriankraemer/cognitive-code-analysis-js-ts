export const Badge = ({ count }: { count: number }) => {
  if (count > 99) {
    return <span className="badge">99+</span>;
  } else if (count > 0) {
    return <span className="badge">{count}</span>;
  } else {
    return null;
  }
};
