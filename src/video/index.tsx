import { Composition, registerRoot } from "remotion";
import { Project } from "../core/project";
import { FPS, outputSize } from "../core/style";
import { durationInFrames, Main, type MainProps } from "./Main";

/** Point d'entrée du rendu Remotion (CLI). Les props (projet + URL de la vidéo) sont passées par --props. */
function Root() {
  return (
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
  );
}

registerRoot(Root);
