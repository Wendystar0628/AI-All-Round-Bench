import Mathlib.LinearAlgebra.Matrix.Rank
import Mathlib.LinearAlgebra.Eigenspace.Minpoly
import Mathlib.Analysis.Complex.Basic
import Mathlib.Tactic

open Module LinearMap Filter
open scoped QuotientGroup

variable {V W E : Type} [AddCommGroup V] [Module ℂ V] [FiniteDimensional ℂ V]
  [AddCommGroup W] [Module ℂ W] [FiniteDimensional ℂ W]
  [AddCommGroup E] [Module ℂ E] [FiniteDimensional ℂ E]

private lemma generic (A B : V →ₗ[ℂ] W) :
    ∀ᶠ t : ℂ in cofinite, finrank ℂ (range A) ≤ finrank ℂ (range (B + t • A)) := by
  obtain ⟨g,hg⟩ := A.rangeRestrict.exists_rightInverse_of_surjective A.range_rangeRestrict
  obtain ⟨p,hp⟩ := A.range.subtype.exists_leftInverse_of_injective
    (ker_eq_bot.mpr A.range.subtype_injective)
  let T : Module.End ℂ (range A) := -(p.comp (B.comp g))
  have aux (v : range A) : p (A (g v)) = v := by
    have h : A.rangeRestrict (g v) = v := DFunLike.congr_fun hg v
    have hh : A (g v) = v := congrArg Subtype.val h
    rw [hh]
    exact DFunLike.congr_fun hp v
  filter_upwards [show ∀ᶠ t in cofinite, ¬ T.HasEigenvalue t from by
    rw [eventually_cofinite]; simpa using T.finite_hasEigenvalue] with t ht
  have inj : Function.Injective ((B + t • A).comp g) := by
    apply ker_eq_bot.mp
    rw [ker_eq_bot']
    intro v hv
    by_contra ne
    apply ht
    apply Module.End.hasEigenvalue_of_hasEigenvector (x := v)
    refine ⟨Module.End.mem_eigenspace_iff.mpr ?_,ne⟩
    have h := congrArg p hv
    simp [aux] at h
    simp [T,neg_eq_iff_add_eq_zero, h]
  rw [← finrank_range_of_inj inj]
  exact Submodule.finrank_mono (range_comp_le_range _ _)


private lemma tangent (F : E →ₗ[ℂ] V →ₗ[ℂ] W) (a : E)
    (mx : ∀ b, finrank ℂ (range (F b)) ≤ finrank ℂ (range (F a)))
    (x : V) (h : F a x = 0) : range (F.flip x) ≤ range (F a) := by
  rintro _ ⟨b,rfl⟩
  let L := toSpanSingleton ℂ W (F b x)
  obtain ⟨u,hu⟩ := (generic ((F a).coprod L) ((F b).coprod (0 : ℂ →ₗ[ℂ] W))).exists
  rw [range_coprod] at hu
  have le : range ((F b).coprod (0 : ℂ →ₗ[ℂ] W) + u • (F a).coprod L) ≤
      range (F (b + u • a)) := by
    rintro _ ⟨⟨v,c⟩, rfl⟩
    refine ⟨v + (u*c) • x, ?_⟩
    simp [L,h,smul_smul,smul_add]
    <;> module
  have eq := Submodule.eq_of_le_of_finrank_eq (show range (F a) ≤ range (F a) ⊔ range L from le_sup_left)
    (le_antisymm (Submodule.finrank_mono le_sup_left)
      ((hu.trans (Submodule.finrank_mono le)).trans (mx _)))
  rw [eq]
  exact (show range L ≤ _ from le_sup_right) (show F b x ∈ range L from ⟨1, by simp [L]⟩)

private lemma dropRank (U : Submodule ℂ W) (A : V →ₗ[ℂ] W) (h : U ≤ range A) :
    finrank ℂ (range (U.mkQ.comp A)) + finrank ℂ U = finrank ℂ (range A) := by
  have e := (U.mkQ.comp A.range.subtype).finrank_range_add_finrank_ker
  rw [range_comp, Submodule.range_subtype, ker_comp,Submodule.ker_mkQ,
    ← Submodule.finrank_map_subtype_eq, Submodule.map_comap_subtype,inf_eq_right.mpr h] at e
  rw [range_comp]
  exact e

private lemma projectBound (F : E →ₗ[ℂ] V →ₗ[ℂ] W) (a : E)
    (mx : ∀ b, finrank ℂ (range (F b)) ≤ finrank ℂ (range (F a)))
    (x : V) (h : F a x = 0) (b : E) (hb : F b x = 0) :
    let U := range (F.flip x)
    finrank ℂ (range (U.mkQ.comp (F b))) + finrank ℂ U ≤ finrank ℂ (range (F a)) := by
  intro U
  have h' := generic (U.mkQ.comp (F b)) (U.mkQ.comp (F a))
  rw [eventually_cofinite] at h'
  obtain ⟨t,ht,h0,hk⟩ := ((generic (F a) (F b)).and ((eventually_cofinite_ne 0).and
    (eventually_cofinite.mpr (h'.preimage (inv_injective.injOn))))).exists
  rw [← map_smul,← map_add] at ht
  change finrank ℂ (range (U.mkQ.comp (F b))) ≤
    finrank ℂ (range (U.mkQ.comp (F a) + t⁻¹ • U.mkQ.comp (F b))) at hk
  have eq : U.mkQ.comp (F a) + t⁻¹ • U.mkQ.comp (F b) = t⁻¹ • U.mkQ.comp (F (b + t • a)) := by
    ext; simp [smul_add,inv_smul_smul₀ h0,add_comm]
  rw [eq,range_smul _ _ (inv_ne_zero h0)] at hk
  have sub := tangent F (b+t • a) (fun c => (mx c).trans ht) x (by simp [h,hb])
  exact (Nat.add_le_add_right hk _).trans ((dropRank U _ sub).le.trans (mx _))

private lemma descend (F : E →ₗ[ℂ] V →ₗ[ℂ] W) (inj : Function.Injective F)
    (K : Submodule ℂ V) (h : ∀ a, K ≤ ker (F a)) :
    ∃ G : E →ₗ[ℂ] (V ⧸ K) →ₗ[ℂ] W, Function.Injective G ∧ ∀ a x, G a (K.mkQ x) = F a x := by
  let G : E →ₗ[ℂ] (V ⧸ K) →ₗ[ℂ] W :=
    { toFun := fun a => K.liftQ (F a) (h a)
      map_add' := by
        intro a b; ext z; simp
      map_smul' := by
        intro t b; ext z; simp }
  refine ⟨G,?_,fun _ _ => rfl⟩
  intro a b e
  apply inj
  ext x
  exact DFunLike.congr_fun e (K.mkQ x)

private lemma maxElem (F : E →ₗ[ℂ] V →ₗ[ℂ] W) : ∃ a, ∀ b,
    finrank ℂ (range (F b)) ≤ finrank ℂ (range (F a)) := by
  classical
  let P (k : ℕ) := ∃ a, finrank ℂ (range (F a)) = k
  obtain ⟨a,ha⟩ := Nat.findGreatest_spec (P := P) (F 0).finrank_range_le ⟨0,rfl⟩
  exact ⟨a, fun b => by rw [ha]; exact le_of_not_gt fun h =>
    Nat.findGreatest_is_greatest h (F b).finrank_range_le ⟨b,rfl⟩⟩

private def SmallBound (n : ℕ) : Prop :=
  ∀ {V W E : Type} [AddCommGroup V] [Module ℂ V] [FiniteDimensional ℂ V]
  [AddCommGroup W] [Module ℂ W] [FiniteDimensional ℂ W]
  [AddCommGroup E] [Module ℂ E] [FiniteDimensional ℂ E],
  finrank ℂ V ≤ n → finrank ℂ W ≤ n →
  ∀ F : E →ₗ[ℂ] V →ₗ[ℂ] W, Function.Injective F →
  ∀ r : ℕ, (∀ a, finrank ℂ (range (F a)) ≤ r) → finrank ℂ E ≤ n * r

private lemma projEstimate {n r : ℕ} (ih : SmallBound n)
    (hv : finrank ℂ V ≤ n) (U : Submodule ℂ W) (hw : finrank ℂ (W ⧸ U) ≤ n)
    (G : E →ₗ[ℂ] V →ₗ[ℂ] W) (inj : Function.Injective G)
    (bd : ∀ a, finrank ℂ (range (U.mkQ.comp (G a))) ≤ r) :
    finrank ℂ E ≤ n*r + finrank ℂ V * finrank ℂ U ∧
    (finrank ℂ V * finrank ℂ U ≤ finrank ℂ E → r = 0 →
      ∀ L : V →ₗ[ℂ] U, ∃ b, ∀ y, G b y = L y) := by
  let P : E →ₗ[ℂ] V →ₗ[ℂ] (W ⧸ U) :=
    { toFun := fun a => U.mkQ.comp (G a)
      map_add' := by intros; ext; simp
      map_smul' := by intros; ext; simp }
  have pr : finrank ℂ (range P) ≤ n*r := by
    refine ih (V := V) (W := W ⧸ U) (E := range P) hv hw P.range.subtype P.range.subtype_injective r ?_
    rintro ⟨_,a,rfl⟩
    exact bd a
  have ok (b : ker P) (y : V) : G b y ∈ U :=
    (Submodule.Quotient.mk_eq_zero U).mp (DFunLike.congr_fun (mem_ker.mp b.property) y)
  let H : ker P →ₗ[ℂ] V →ₗ[ℂ] U :=
    { toFun := fun b => (G b).codRestrict U (ok b)
      map_add' := by intros; ext; simp
      map_smul' := by intros; ext; simp }
  have hi : Function.Injective H := by
    intro a b e
    apply Subtype.ext
    apply inj
    ext x
    exact congrArg Subtype.val (DFunLike.congr_fun e x)
  have d := P.finrank_range_add_finrank_ker
  have l := finrank_le_finrank_of_injective hi
  rw [finrank_linearMap] at l
  refine ⟨by omega, ?_⟩
  intro full zero L
  have sur : Function.Surjective H := by
    apply range_eq_top.mp
    apply Submodule.eq_of_le_of_finrank_eq le_top
    rw [finrank_range_of_inj hi,finrank_top, finrank_linearMap]
    rw [zero,mul_zero] at pr
    omega
  obtain ⟨b,rfl⟩ := sur L
  exact ⟨b,fun _ => rfl⟩

private lemma fullImage (F : E →ₗ[ℂ] V →ₗ[ℂ] W) (a : E)
    (mx : ∀ b, finrank ℂ (range (F b)) ≤ finrank ℂ (range (F a)))
    (x : V) (h : F a x = 0) (small : finrank ℂ (range (F a)) < finrank ℂ V)
    (U : Submodule ℂ W) (e : finrank ℂ U = finrank ℂ (range (F a)))
    (hU : range (F a) ≤ U)
    (full : ∀ L : (V ⧸ (ℂ ∙ x)) →ₗ[ℂ] U, ∃ b, ∀ y, F b y = L ((ℂ ∙ x).mkQ y) ∧ F b x = 0)
    (kill : ∀ b, F b x = 0 → range (F b) ≤ U) : ∀ b, range (F b) ≤ U := by
  intro b
  by_cases hb : F b x = 0
  · exact kill b hb
  obtain ⟨t,ht⟩ := (generic (F a) (F b)).exists
  rw [← map_smul,← map_add] at ht
  let c := b+t • a
  have cx : F c x ≠ 0 := by simpa [c,h]
  have ne : ker (F c) ≠ ⊥ := by
    intro eq
    have l := finrank_range_of_inj (ker_eq_bot.mp eq)
    exact small.not_ge (l ▸ mx c)
  obtain ⟨y,hy,ny⟩ := Submodule.exists_mem_ne_zero_of_ne_bot ne
  let K := ℂ ∙ x
  have yn : K.mkQ y ≠ 0 := by
    intro eq
    obtain ⟨s,rfl⟩ := Submodule.mem_span_singleton.mp ((Submodule.Quotient.mk_eq_zero K).mp eq)
    have := mem_ker.mp hy
    rw [map_smul] at this
    exact ny (by rw [(smul_eq_zero.mp this).resolve_right cx, zero_smul])
  let J := toSpanSingleton ℂ (V ⧸ K) (K.mkQ y)
  obtain ⟨p,hp⟩ := J.exists_leftInverse_of_injective (by
    rw [ker_eq_bot']; intro z hz; exact (smul_eq_zero.mp hz).resolve_right yn)
  have py : p (K.mkQ y) = 1 := by simpa [J] using DFunLike.congr_fun hp 1
  have le : U ≤ range (F c) := by
    intro w hw
    obtain ⟨b',e'⟩ := full ((toSpanSingleton ℂ U ⟨w,hw⟩).comp p)
    apply tangent F c (fun d => (mx d).trans ht) y (mem_ker.mp hy)
    refine ⟨b',?_⟩
    change F b' y = w
    rw [(e' y).1,comp_apply,py]
    simp
  have eq := Submodule.eq_of_le_of_finrank_eq le (e.trans (le_antisymm (mx c) ht).symm)
  rintro _ ⟨v,rfl⟩
  have h1 : F c v ∈ U := by rw [eq]; exact mem_range_self _ _
  have h2 := U.smul_mem t (hU (mem_range_self (F a) v))
  simpa [c] using U.sub_mem h1 h2

set_option maxHeartbeats 1600000 in
private lemma column {n : ℕ} (ih : SmallBound n)
    (hv : finrank ℂ V ≤ n+1) (hw : finrank ℂ W ≤ n+1)
    (F : E →ₗ[ℂ] V →ₗ[ℂ] W) (inj : Function.Injective F) (a : E)
    (mx : ∀ b, finrank ℂ (range (F b)) ≤ finrank ℂ (range (F a))) :
    let r := finrank ℂ (range (F a))
    finrank ℂ E ≤ (n+1)*r ∧
    (finrank ℂ E = (n+1)*r →
      (∀ b, range (F b) ≤ range (F a)) ∨ (∀ b, ker (F a) ≤ ker (F b))) := by
  intro r
  by_cases common : ∀ b, ker (F a) ≤ ker (F b)
  · refine ⟨?_, fun _ => .inr common⟩
    obtain ⟨G,gi,_⟩ := descend F inj _ common
    have l := finrank_le_finrank_of_injective gi
    rw [finrank_linearMap] at l
    have e : finrank ℂ (V ⧸ ker (F a)) = r := by
      have := (ker (F a)).finrank_quotient_add_finrank
      have := (F a).finrank_range_add_finrank_ker
      omega
    rw [e,mul_comm] at l
    exact l.trans (Nat.mul_le_mul_right _ hw)
  push Not at common
  obtain ⟨b,hb⟩ := common
  obtain ⟨x,hx,bx⟩ := Set.not_subset.mp (show ¬ (ker (F a) : Set V) ⊆ ker (F b) from hb)
  have ax : F a x = 0 := hx
  have xn : x ≠ 0 := by rintro rfl; simp at bx
  let K := ℂ ∙ x
  let U := range (F.flip x)
  let Z := ker (F.flip x)
  have pos : 0 < finrank ℂ U := Nat.pos_of_ne_zero (by
    intro eq
    have e := range_eq_bot.mp (Submodule.finrank_eq_zero.mp eq)
    exact bx (show F.flip x b = 0 by rw [e]; simp))
  have le : U ≤ range (F a) := tangent F a mx x ax
  have ur : finrank ℂ U ≤ r := Submodule.finrank_mono le
  have q : finrank ℂ (V ⧸ K) + 1 = finrank ℂ V := by
    simpa only [K,finrank_span_singleton xn] using K.finrank_quotient_add_finrank
  have w := U.finrank_quotient_add_finrank
  have xd : finrank ℂ U + finrank ℂ Z = finrank ℂ E := (F.flip x).finrank_range_add_finrank_ker
  obtain ⟨G,gi,ge⟩ := descend (F.comp Z.subtype) (inj.comp Z.subtype_injective) K
    (by intro c; exact (Submodule.span_singleton_le_iff_mem _ _).mpr (mem_ker.mp c.property))
  have bd (c : Z) : finrank ℂ (range (U.mkQ.comp (G c))) ≤ r - finrank ℂ U := by
    have e : G c ∘ₗ K.mkQ = F c := LinearMap.ext (ge c)
    have rg : range (G c) = range (F c) := by
      rw [← e, range_comp_of_range_eq_top _ (range_eq_top.mpr K.mkQ_surjective)]
    rw [range_comp,rg,← range_comp]
    exact Nat.le_sub_of_add_le (projectBound F a mx x ax c (mem_ker.mp c.property))
  have vq : finrank ℂ (V ⧸ K) ≤ n := by omega
  obtain ⟨ineq,all⟩ := projEstimate ih vq U (by omega) G gi bd
  have l : finrank ℂ E ≤ n*r + finrank ℂ U := by
    rw [Nat.mul_sub] at ineq
    have := Nat.mul_le_mul_right (finrank ℂ U) vq
    have := Nat.mul_le_mul_left n ur
    omega
  rw [Nat.succ_mul]
  refine ⟨by omega,fun eq => .inl ?_⟩
  have e : finrank ℂ U = r := by omega
  have ue : U = range (F a) := Submodule.eq_of_le_of_finrank_eq le e
  rw [← ue]
  have small : r < finrank ℂ V := by
    have ne : ker (F a) ≠ ⊥ := by intro bot; exact xn ((ker_eq_bot'.mp bot) x ax)
    have h := mt Submodule.finrank_eq_zero.mp ne
    have := (F a).finrank_range_add_finrank_ker
    omega
  apply fullImage F a mx x ax small U e ue.ge
  · intro L
    obtain ⟨c,hc⟩ := all (by rw [e]; have := Nat.mul_le_mul_right r vq; omega) (by omega) L
    refine ⟨c,fun y => ⟨?_,mem_ker.mp c.property⟩⟩
    exact (ge c y).symm.trans (hc _)
  intro c hc
  have z := projectBound F a mx x ax c hc
  change finrank ℂ (range (U.mkQ.comp (F c))) + finrank ℂ U ≤ r at z
  have zero := range_eq_bot.mp (Submodule.finrank_eq_zero.mp
    (show finrank ℂ (range (U.mkQ.comp (F c))) = 0 by omega))
  rintro _ ⟨v,rfl⟩
  exact (Submodule.Quotient.mk_eq_zero U).mp (DFunLike.congr_fun zero v)

private lemma bounds (n : ℕ) : SmallBound n := by
  induction n with
  | zero =>
    intro V W E _ _ _ _ _ _ _ _ _ hv hw F inj r _
    have l := finrank_le_finrank_of_injective inj
    rw [finrank_linearMap, Nat.eq_zero_of_le_zero hv,zero_mul] at l
    exact l.trans (Nat.zero_le _)
  | succ n ih =>
    intro V W E _ _ _ _ _ _ _ _ _ hv hw F inj r h
    obtain ⟨a,mx⟩ := maxElem F
    exact (column ih hv hw F inj a mx).1.trans (Nat.mul_le_mul_left _ (h a))

theorem problem6 (n r : ℕ) (hr : r ≤ n)
    (S : Submodule ℂ (Matrix (Fin n) (Fin n) ℂ))
    (hS : ∀ A ∈ S, A.rank ≤ r) :
    Module.finrank ℂ S ≤ n * r ∧ (Module.finrank ℂ S = n * r →
      (∃ U : Submodule ℂ (Fin n → ℂ), Module.finrank ℂ U = r ∧
        ∀ A ∈ S, LinearMap.range A.mulVecLin ≤ U) ∨
      (∃ W : Submodule ℂ (Fin n → ℂ), Module.finrank ℂ W = n - r ∧
        ∀ A ∈ S, W ≤ LinearMap.ker A.mulVecLin)) := by
  let F : S →ₗ[ℂ] (Fin n → ℂ) →ₗ[ℂ] (Fin n → ℂ) :=
    Matrix.toLin'.toLinearMap.comp S.subtype
  have inj : Function.Injective F := Matrix.toLin'.injective.comp S.subtype_injective
  have dim : finrank ℂ (Fin n → ℂ) = n := by simp
  have h (a : S) : finrank ℂ (range (F a)) ≤ r := hS a a.property
  refine ⟨bounds n dim.le dim.le F inj r h,?_⟩
  intro eq
  by_cases z : n = 0
  · exact .inl ⟨⊤,by rw [finrank_top,dim]; omega,fun _ _ => le_top⟩
  obtain ⟨a,mx⟩ := maxElem F
  have l := bounds n dim.le dim.le F inj _ mx
  have rank : finrank ℂ (range (F a)) = r := by
    apply le_antisymm (h a)
    apply Nat.le_of_mul_le_mul_left _ (Nat.pos_of_ne_zero z)
    rwa [← eq]
  have e : n - 1 + 1 = n := by omega
  have main := column (bounds (n-1)) (dim.trans e.symm).le (dim.trans e.symm).le F inj a mx
  rcases main.2 (by rw [e,rank,eq]) with u|w
  · exact .inl ⟨_,rank,fun A hA => u ⟨A,hA⟩⟩
  · refine .inr ⟨ker (F a),?_,fun A hA => w ⟨A,hA⟩⟩
    have := (F a).finrank_range_add_finrank_ker
    omega

#print axioms problem6