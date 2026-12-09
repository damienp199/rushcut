import { Composition, registerRoot } from "remotion";
import { Project } from "../core/project";
import { FPS, outputSize } from "../core/style";
import { durationInFrames, Main, type MainProps } from "./Main";

/** Point d'entrée du rendu Remotion (CLI). Les props (projet + URL de la vidéo) sont passées par --props. */
function Root() {
  return (
    <>
      {/* `rushcut diagnostic` en rend une image : Chrome ouvre-t-il un onglet sur ce Mac (ADR 0031) ? */}
      <Composition id="Diagnostic" component={() => <div style={{ background: "#e33", width: "100%", height: "100%" }} />} fps={FPS} width={64} height={64} durationInFrames={1} />
      <Composition
      id="Main"
      component={Main}
      fps={FPS}
      width={1080}
      height={1920}
      durationInFrames={1}
      defaultProps={{} as MainProps}
      calculateMetadata={({ props }) => {
        const project = Project.parse(props.project);
        const { width, height } = outputSize(project);
        return { durationInFrames: durationInFrames(project), width, height, props: { ...props, project } };
      }}
      />
    </>
  );
}

registerRoot(Root);
