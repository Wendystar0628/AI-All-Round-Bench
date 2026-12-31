import Lean
import Lean.Replay

open Lean Elab

abbrev Decls := Std.HashMap Name ConstantInfo

/-- The official goals are the only source file elaborated here. -/
unsafe def compileOfficial : IO (Environment × Decls) := do
  let ctx := Parser.mkInputContext (← IO.FS.readFile "Expected.lean") "Expected.lean"
  let (header, ps, msgs) ← Parser.parseHeader ctx
  enableInitializersExecution
  let (env, msgs) ← processHeader header {} msgs ctx
  let result ← IO.processCommands ctx ps (Command.mkState env msgs {})
  let messages := result.commandState.messages
  if messages.hasErrors then
    for msg in messages.toList do IO.eprintln (← msg.toString)
    throw <| IO.userError "Official targets did not compile"
  return (env, Std.HashMap.ofList result.commandState.env.constants.map₂.toList)

/-- Declarations of a separately compiled answer. A `module` file keeps its proofs in the private part. -/
def readAnswer (number : String) : IO Decls := do
  let file : System.FilePath := "Answer" ++ number ++ ".olean"
  let parts ← #[file, file.addExtension "server", file.addExtension "private"].filterM (·.pathExists)
  let some (data, _) := (← readModuleDataParts parts).back? | throw <| IO.userError "No compiled answer"
  return Std.HashMap.ofList (data.constNames.zip data.constants).toList

def check (base : Kernel.Environment) (official submitted : Decls) (number : String) : IO String := do
  let name := ("problem" ++ number).toName
  let target := ("OfficialGoal" ++ number).toName
  unless (submitted[name]?).any (·.isTheorem) do return "missing_theorem"
  let mut fresh : Decls := {}
  for (n, c) in submitted do
    if c.isAxiom || c.getUsedConstantsAsSet.contains `sorryAx then return "forbidden"
    -- In particular, the definitions of hValue, law7, IsoH and Cube20
    -- are supplied by the official problem, not by the solution.
    if !official.contains n then fresh := fresh.insert n c
  let tested ← try base.replay fresh catch ex =>
    IO.eprintln s!"Q{number} replay: {ex}"
    return "invalid_proof"
  -- The kernel must type-check this new theorem with exactly the given proof.
  let witness : TheoremVal := {
    name := `OfficialChecked
    type := mkConst target
    value := mkConst name
    levelParams := []
  }
  let .ok result := tested.addDeclCore 0 0 (.thmDecl witness) (cancelTk? := none)
    | return "wrong_target"
  let env := Environment.ofKernelEnv result
  let (axs, _) ← (collectAxioms `OfficialChecked : CoreM (Array Name)).toIO
    {fileName := "Judge", fileMap := default} {env}
  IO.eprintln s!"Q{number} axioms: {axs}"
  if axs.any (fun a => ![`propext, `Classical.choice, `Quot.sound].contains a) then
    return "forbidden"
  return "verified"

unsafe def main (questions : List String) : IO Unit := do
  initSearchPath (← findSysroot)
  let (env, official) ← compileOfficial
  let base ← env.toKernelEnv.replay official
  let mut rows := ""
  for q in questions do
    let outcome ← check base official (← readAnswer q) q
    IO.println s!"{q} {outcome}"
    rows := rows ++ s!"{q} {outcome}\n"
  IO.FS.writeFile "results.txt" rows
