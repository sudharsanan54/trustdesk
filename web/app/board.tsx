export function Board(props: { title: string; text: string; children?: React.ReactNode }) {
  return (
    <div className="board">
      <div className="wrap head">
        <h1>{props.title}</h1>
        <p>{props.text}</p>
        {props.children}
      </div>
    </div>
  );
}
