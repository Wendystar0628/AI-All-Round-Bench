import Mathlib.Analysis.MeanInequalities
import Mathlib.Analysis.SpecialFunctions.BinaryEntropy
import Mathlib.Data.Finset.Interval
import Mathlib.Data.Finset.Powerset

open Finset

lemma two_term (a b : ℕ) (hab : b ≤ a) :
    a ^ a * b ^ b * 2 ^ (2 * b) ≤ (a + b) ^ (a + b) := by
  rcases Nat.eq_zero_or_pos b with hb | hb
  · subst hb
    simp
  have ha : 0 < a := lt_of_lt_of_le hb hab
  have haR : (0 : ℝ) < a := by exact_mod_cast ha
  have hbR : (0 : ℝ) < b := by exact_mod_cast hb
  have habR : (b : ℝ) ≤ a := by exact_mod_cast hab
  set p : ℝ := b / (a + b) with hp
  have hp0 : 0 ≤ p := by positivity
  have hp2 : p ≤ 2⁻¹ := by
    rw [hp, div_le_iff₀ (by positivity)]
    linarith
  have hconc := Real.strictConcave_binEntropy.concaveOn.2
    (show (0 : ℝ) ∈ Set.Icc (0 : ℝ) 1 by norm_num)
    (show (2⁻¹ : ℝ) ∈ Set.Icc (0 : ℝ) 1 by norm_num)
    (show 0 ≤ 1 - 2 * p by linarith) (show 0 ≤ 2 * p by linarith) (by ring)
  simp only [smul_eq_mul, mul_zero, zero_add, Real.binEntropy_zero,
    Real.binEntropy_two_inv] at hconc
  rw [show 2 * p * 2⁻¹ = p by ring] at hconc
  have h1p : 1 - p = a / (a + b) := by
    rw [hp]
    field_simp
    ring
  rw [Real.binEntropy, h1p, hp, inv_div, inv_div, Real.log_div (by positivity) hbR.ne',
    Real.log_div (by positivity) haR.ne'] at hconc
  have hkey : (a : ℝ) * Real.log a + b * Real.log b + (2 * b) * Real.log 2
      ≤ (a + b) * Real.log (a + b) := by
    have hpos : (0 : ℝ) < a + b := by positivity
    have h2 := mul_le_mul_of_nonneg_left hconc hpos.le
    have e1 : ((a : ℝ) + b) * (2 * (b / (a + b)) * Real.log 2) = 2 * b * Real.log 2 := by
      field_simp
    have e2 : ((a : ℝ) + b) * (b / (a + b) * (Real.log (a + b) - Real.log b)
          + a / (a + b) * (Real.log (a + b) - Real.log a))
        = b * (Real.log (a + b) - Real.log b) + a * (Real.log (a + b) - Real.log a) := by
      field_simp
    rw [e1, e2] at h2
    linarith
  have hR : ((a : ℝ) ^ a * (b : ℝ) ^ b * 2 ^ (2 * b)) ≤ ((a : ℝ) + b) ^ (a + b) := by
    rw [← Real.log_le_log_iff (by positivity) (by positivity)]
    rw [Real.log_mul (by positivity) (by positivity),
      Real.log_mul (by positivity) (by positivity), Real.log_pow, Real.log_pow,
      Real.log_pow, Real.log_pow]
    push_cast
    exact hkey
  exact_mod_cast hR

section

variable {α : Type*} [DecidableEq α]

lemma downset_bound (s : Finset α) : ∀ D : Finset (Finset α), (∀ Y ∈ D, Y ⊆ s) →
    (∀ Y ∈ D, ∀ i ∈ Y, Y.erase i ∈ D) →
    2 ^ (2 * ∑ Y ∈ D, Y.card) ≤ D.card ^ D.card := by
  induction s using Finset.induction with
  | empty =>
    intro D hsub _
    have h0 : ∑ Y ∈ D, Y.card = 0 := by
      refine sum_eq_zero fun Y hY => ?_
      rw [subset_empty.mp (hsub Y hY), card_empty]
    rw [h0, mul_zero, pow_zero]
    rcases Nat.eq_zero_or_pos D.card with h | h
    · rw [h, pow_zero]
    · exact Nat.one_le_pow _ _ h
  | insert i s hi ih =>
    intro D hsub hdown
    set D0 := D.filter (fun Y => i ∉ Y) with hD0
    set E := D.filter (fun Y => i ∈ Y) with hE
    set D1 := E.image (fun Y => Y.erase i) with hD1
    have hinj : Set.InjOn (fun Y : Finset α => Y.erase i) E := by
      intro Y hY Z hZ h
      rw [hE, coe_filter] at hY hZ
      have h' : insert i (Y.erase i) = insert i (Z.erase i) := congrArg (insert i) h
      rwa [insert_erase hY.2, insert_erase hZ.2] at h'
    have hcard1 : D1.card = E.card := card_image_of_injOn hinj
    have hsub10 : D1 ⊆ D0 := by
      intro Z hZ
      rw [hD1, mem_image] at hZ
      obtain ⟨Y, hY, rfl⟩ := hZ
      rw [hE, mem_filter] at hY
      rw [hD0, mem_filter]
      exact ⟨hdown Y hY.1 i hY.2, notMem_erase _ _⟩
    have h0sub : ∀ Y ∈ D0, Y ⊆ s := by
      intro Y hY x hx
      rw [hD0, mem_filter] at hY
      rcases mem_insert.mp (hsub Y hY.1 hx) with rfl | h
      · exact absurd hx hY.2
      · exact h
    have h0down : ∀ Y ∈ D0, ∀ j ∈ Y, Y.erase j ∈ D0 := by
      intro Y hY j hj
      rw [hD0, mem_filter] at hY ⊢
      exact ⟨hdown Y hY.1 j hj, fun h => hY.2 (mem_of_mem_erase h)⟩
    have h1down : ∀ Y ∈ D1, ∀ j ∈ Y, Y.erase j ∈ D1 := by
      intro Z hZ j hj
      rw [hD1, mem_image] at hZ ⊢
      obtain ⟨Y, hY, rfl⟩ := hZ
      rw [hE, mem_filter] at hY
      have hji := (mem_erase.mp hj)
      refine ⟨Y.erase j, ?_, erase_right_comm⟩
      rw [hE, mem_filter]
      exact ⟨hdown Y hY.1 j hji.2, mem_erase.mpr ⟨hji.1.symm, hY.2⟩⟩
    have ih0 := ih D0 h0sub h0down
    have ih1 := ih D1 (fun Y hY => h0sub Y (hsub10 hY)) h1down
    have hcard : D.card = D0.card + D1.card := by
      rw [hcard1, hD0, hE, add_comm]
      exact (card_filter_add_card_filter_not (s := D) (fun Y => i ∈ Y)).symm
    have hsumE : ∑ Y ∈ E, Y.card = ∑ Z ∈ D1, Z.card + D1.card := by
      rw [hcard1, hD1, sum_image hinj, card_eq_sum_ones E, ← sum_add_distrib]
      refine sum_congr rfl fun Y hY => ?_
      rw [hE, mem_filter] at hY
      exact (card_erase_add_one hY.2).symm
    have hsum : ∑ Y ∈ D, Y.card
        = ∑ Y ∈ D0, Y.card + ∑ Z ∈ D1, Z.card + D1.card := by
      rw [← sum_filter_add_sum_filter_not D (fun Y => i ∈ Y), ← hE, ← hD0, hsumE]
      ring
    rw [hsum, hcard]
    calc 2 ^ (2 * (∑ Y ∈ D0, Y.card + ∑ Z ∈ D1, Z.card + D1.card))
        = 2 ^ (2 * ∑ Y ∈ D0, Y.card) * 2 ^ (2 * ∑ Z ∈ D1, Z.card)
            * 2 ^ (2 * D1.card) := by
          rw [← pow_add, ← pow_add]
          ring_nf
      _ ≤ D0.card ^ D0.card * D1.card ^ D1.card * 2 ^ (2 * D1.card) :=
          Nat.mul_le_mul_right _ (Nat.mul_le_mul ih0 ih1)
      _ ≤ (D0.card + D1.card) ^ (D0.card + D1.card) :=
          two_term _ _ (card_le_card hsub10)

/-- Membership in the up-compression of a family. -/
lemma mem_compress (F : Finset (Finset α)) (i : α) (X : Finset α) :
    X ∈ F.image (fun Y => if insert i Y ∈ F then Y else insert i Y) ↔
      (i ∈ X ∧ (X ∈ F ∨ X.erase i ∈ F)) ∨ (i ∉ X ∧ X ∈ F ∧ insert i X ∈ F) := by
  rw [mem_image]
  constructor
  · rintro ⟨Y, hY, rfl⟩
    split_ifs with h
    · by_cases hi : i ∈ Y
      · exact Or.inl ⟨hi, Or.inl hY⟩
      · exact Or.inr ⟨hi, hY, h⟩
    · refine Or.inl ⟨mem_insert_self _ _, Or.inr ?_⟩
      have hi : i ∉ Y := fun hi => h (by rwa [insert_eq_of_mem hi])
      rwa [erase_insert hi]
  · rintro (⟨hi, h⟩ | ⟨_, hX, hins⟩)
    · by_cases hX : X ∈ F
      · refine ⟨X, hX, ?_⟩
        rw [if_pos (by rwa [insert_eq_of_mem hi])]
      · have h' := h.resolve_left hX
        refine ⟨X.erase i, h', ?_⟩
        rw [insert_erase hi, if_neg hX]
    · exact ⟨X, hX, if_pos hins⟩

structure Good (A : Finset (Finset α)) (V T : Finset α) (φ : Finset α → Finset α) : Prop where
  inj : Set.InjOn φ A
  le : ∀ a ∈ A, a ⊆ φ a
  sub : ∀ a ∈ A, φ a ⊆ V
  absorb : ∀ X ∈ A.image φ, ∀ c ∈ A, X ∪ c ∈ A.image φ
  disj : ∀ a ∈ A, ∀ b ∈ A, a ⊆ φ b → b ⊆ φ a → a = b
  up : ∀ j ∈ T, ∀ X ∈ A.image φ, insert j X ∈ A.image φ

lemma exists_good (A : Finset (Finset α))
    (hunion : ∀ a ∈ A, ∀ b ∈ A, a ∪ b ∈ A) (V : Finset α) (hV : ∀ a ∈ A, a ⊆ V)
    (T : Finset α) : T ⊆ V → ∃ φ, Good A V T φ := by
  induction T using Finset.induction with
  | empty =>
    intro _
    refine ⟨id, ⟨Set.injOn_id _, fun a _ => Subset.rfl, hV, ?_, ?_, by simp⟩⟩
    · intro X hX c hc
      rw [image_id] at hX ⊢
      exact hunion X hX c hc
    · intro a _ b _ hab hba
      exact Subset.antisymm hab hba
  | insert i T _ ih =>
    intro hT
    have hiV : i ∈ V := hT (mem_insert_self _ _)
    obtain ⟨φ, hφ⟩ := ih (fun x hx => hT (mem_insert_of_mem hx))
    set F := A.image φ with hF
    set ψ := fun a => if insert i (φ a) ∈ F then φ a else insert i (φ a) with hψ
    have himage : A.image ψ = F.image (fun Y => if insert i Y ∈ F then Y else insert i Y) := by
      rw [hF, image_image]
      rfl
    have hmem : ∀ X, X ∈ A.image ψ ↔
        (i ∈ X ∧ (X ∈ F ∨ X.erase i ∈ F)) ∨ (i ∉ X ∧ X ∈ F ∧ insert i X ∈ F) := by
      intro X
      rw [himage]
      exact mem_compress F i X
    have hφF : ∀ a ∈ A, φ a ∈ F := fun a ha => mem_image_of_mem _ ha
    have hsubψ : ∀ a, φ a ⊆ ψ a := by
      intro a
      simp only [hψ]
      split_ifs
      · exact Subset.rfl
      · exact subset_insert _ _
    have hψsub : ∀ a, ψ a ⊆ insert i (φ a) := by
      intro a
      simp only [hψ]
      split_ifs
      · exact subset_insert _ _
      · exact Subset.rfl
    refine ⟨ψ, ⟨?_, ?_, ?_, ?_, ?_, ?_⟩⟩
    · intro a ha b hb hab
      apply hφ.inj ha hb
      simp only [hψ] at hab
      split_ifs at hab with h1 h2 h2
      · exact hab
      · exact absurd (hab ▸ hφF a ha) h2
      · exact absurd (hab.symm ▸ hφF b hb) h1
      · have hia : i ∉ φ a := fun h => h1 (by rw [insert_eq_of_mem h]; exact hφF a ha)
        have hib : i ∉ φ b := fun h => h2 (by rw [insert_eq_of_mem h]; exact hφF b hb)
        have := congrArg (fun s => s.erase i) hab
        simpa [erase_insert hia, erase_insert hib] using this
    · exact fun a ha => (hφ.le a ha).trans (hsubψ a)
    · exact fun a ha => (hψsub a).trans (insert_subset hiV (hφ.sub a ha))
    · intro X hX c hc
      rw [hmem] at hX ⊢
      rcases hX with ⟨hiX, h⟩ | ⟨hiX, hXF, hins⟩
      · refine Or.inl ⟨mem_union_left _ hiX, ?_⟩
        rcases h with h | h
        · exact Or.inl (hφ.absorb X h c hc)
        · have h' := hφ.absorb _ h c hc
          by_cases hic : i ∈ c
          · have e : X.erase i ∪ c = X ∪ c := by
              ext x
              simp only [mem_union, mem_erase]
              constructor
              · rintro (⟨_, hx⟩ | hx)
                · exact Or.inl hx
                · exact Or.inr hx
              · rintro (hx | hx)
                · by_cases hxi : x = i
                  · exact Or.inr (hxi ▸ hic)
                  · exact Or.inl ⟨hxi, hx⟩
                · exact Or.inr hx
            exact Or.inl (e ▸ h')
          · have e : X.erase i ∪ c = (X ∪ c).erase i := by
              rw [erase_union_distrib, erase_eq_of_notMem hic]
            exact Or.inr (e ▸ h')
      · have h1 := hφ.absorb X hXF c hc
        have h2 := hφ.absorb _ hins c hc
        rw [insert_union] at h2
        by_cases hic : i ∈ c
        · exact Or.inl ⟨mem_union_right _ hic, Or.inl h1⟩
        · refine Or.inr ⟨?_, h1, h2⟩
          rw [mem_union, not_or]
          exact ⟨hiX, hic⟩
    · intro a ha b hb hab hba
      have main : ∀ a ∈ A, ∀ b ∈ A, a ⊆ ψ b → b ⊆ ψ a → ¬ b ⊆ φ a → False := by
        intro a ha b hb hab hba hn
        obtain ⟨x, hxb, hxa⟩ := not_subset.mp hn
        have hxi : x = i := by
          rcases mem_insert.mp (hψsub a (hba hxb)) with h | h
          · exact h
          · exact absurd h hxa
        subst hxi
        have hnot : insert x (φ a) ∉ F := by
          intro h
          apply hxa
          have : ψ a = φ a := if_pos h
          exact this ▸ hba hxb
        have hbsub : b ⊆ insert x (φ a) := hba.trans (hψsub a)
        have e : φ a ∪ b = insert x (φ a) := by
          apply Subset.antisymm
          · exact union_subset (subset_insert _ _) hbsub
          · exact insert_subset (mem_union_right _ hxb) subset_union_left
        exact hnot (e ▸ hφ.absorb _ (hφF a ha) b hb)
      have h1 : b ⊆ φ a := by
        by_contra h
        exact main a ha b hb hab hba h
      have h2 : a ⊆ φ b := by
        by_contra h
        exact main b hb a ha hba hab h
      exact hφ.disj a ha b hb h2 h1
    · intro j hj X hX
      rw [hmem] at hX ⊢
      by_cases hji : j = i
      · subst hji
        refine Or.inl ⟨mem_insert_self _ _, ?_⟩
        rcases hX with ⟨hiX, h⟩ | ⟨hiX, _, hins⟩
        · rwa [insert_eq_of_mem hiX]
        · exact Or.inl hins
      have hjT : j ∈ T := (mem_insert.mp hj).resolve_left hji
      rcases hX with ⟨hiX, h⟩ | ⟨hiX, hXF, hins⟩
      · refine Or.inl ⟨mem_insert_of_mem hiX, ?_⟩
        rcases h with h | h
        · exact Or.inl (hφ.up j hjT X h)
        · have h' := hφ.up j hjT _ h
          rw [← erase_insert_of_ne hji] at h'
          exact Or.inr h'
      · refine Or.inr ⟨?_, hφ.up j hjT X hXF, ?_⟩
        · rw [mem_insert, not_or]
          exact ⟨Ne.symm hji, hiX⟩
        · rw [Finset.insert_comm]
          exact hφ.up j hjT _ hins

end

lemma am_gm_pow {ι : Type*} (s : Finset ι) (hs : s.Nonempty) (x : ι → ℕ) :
    s.card ^ s.card * 2 ^ (∑ i ∈ s, x i) ≤ (∑ i ∈ s, 2 ^ x i) ^ s.card := by
  have hN : 0 < s.card := hs.card_pos
  have hNR : (0 : ℝ) < s.card := by exact_mod_cast hN
  have h := Real.geom_mean_le_arith_mean s (fun _ => (1 : ℝ)) (fun i => (2 : ℝ) ^ x i)
    (fun _ _ => zero_le_one) (by simpa using hNR) (fun _ _ => by positivity)
  simp only [Real.rpow_one, sum_const, nsmul_eq_mul, mul_one, one_mul] at h
  have h2 := pow_le_pow_left₀ (by positivity) h s.card
  rw [Real.rpow_inv_natCast_pow (prod_nonneg fun _ _ => by positivity) hN.ne',
    div_pow, le_div_iff₀ (by positivity), prod_pow_eq_pow_sum, mul_comm] at h2
  exact_mod_cast h2

theorem problem4 {α : Type*} [DecidableEq α]
    (A : Finset (Finset α)) (hA : A.Nonempty)
    (hunion : ∀ a ∈ A, ∀ b ∈ A, a ∪ b ∈ A) :
    A.card ^ A.card ≤ 2 ^ (2 * ∑ a ∈ A, a.card) := by
  set V := A.biUnion id with hVdef
  have hV : ∀ a ∈ A, a ⊆ V := fun a ha => subset_biUnion_of_mem id ha
  obtain ⟨φ, hφ⟩ := exists_good A hunion V hV V Subset.rfl
  set n := V.card with hn
  set N := A.card with hN
  -- disjoint intervals
  have hdisj : (A : Set (Finset α)).PairwiseDisjoint (fun a => Finset.Icc a (φ a)) := by
    intro a ha b hb hab
    change Disjoint (Finset.Icc a (φ a)) (Finset.Icc b (φ b))
    rw [Finset.disjoint_left]
    intro X hXa hXb
    rw [Finset.mem_Icc] at hXa hXb
    exact hab (hφ.disj a ha b hb (le_trans hXa.1 hXb.2) (le_trans hXb.1 hXa.2))
  have h1 : ∑ a ∈ A, 2 ^ ((φ a).card - a.card) ≤ 2 ^ n := by
    have e : ∑ a ∈ A, 2 ^ ((φ a).card - a.card) = (A.biUnion fun a => Finset.Icc a (φ a)).card := by
      rw [card_biUnion hdisj]
      exact sum_congr rfl fun a ha => (card_Icc_finset (hφ.le a ha)).symm
    rw [e, hn, ← card_powerset]
    apply card_le_card
    intro X hX
    rw [mem_biUnion] at hX
    obtain ⟨a, ha, hX⟩ := hX
    rw [Finset.mem_Icc] at hX
    exact mem_powerset.mpr (le_trans hX.2 (hφ.sub a ha))
  -- downset of complements
  set D := A.image (fun a => V \ φ a) with hD
  have hinjD : Set.InjOn (fun a => V \ φ a) A := by
    intro a ha b hb h
    apply hφ.inj ha hb
    have h' : V \ (V \ φ a) = V \ (V \ φ b) := congrArg (fun s => V \ s) h
    rwa [Finset.sdiff_sdiff_eq_self (hφ.sub a ha), Finset.sdiff_sdiff_eq_self (hφ.sub b hb)] at h'
  have h2 : 2 ^ (2 * ∑ a ∈ A, (V \ φ a).card) ≤ N ^ N := by
    have := downset_bound V D (by
      intro Y hY
      rw [hD, mem_image] at hY
      obtain ⟨a, _, rfl⟩ := hY
      exact sdiff_subset) (by
      intro Y hY i hi
      rw [hD, mem_image] at hY ⊢
      obtain ⟨a, ha, rfl⟩ := hY
      have hiV : i ∈ V := (mem_sdiff.mp hi).1
      have := hφ.up i hiV (φ a) (mem_image_of_mem _ ha)
      rw [mem_image] at this
      obtain ⟨b, hb, hbe⟩ := this
      refine ⟨b, hb, ?_⟩
      rw [hbe, sdiff_insert])
    rwa [hD, sum_image hinjD, card_image_of_injOn hinjD, ← hN] at this
  have h3 := am_gm_pow A hA (fun a => (φ a).card - a.card)
  rw [← hN] at h3
  have h4 : N ^ N * 2 ^ (∑ a ∈ A, ((φ a).card - a.card)) ≤ 2 ^ (n * N) := by
    rw [pow_mul]
    exact h3.trans (Nat.pow_le_pow_left h1 N)
  set s := ∑ a ∈ A, a.card with hs
  set t := ∑ a ∈ A, (φ a).card with ht
  set u := ∑ a ∈ A, ((φ a).card - a.card) with hu
  set w := ∑ a ∈ A, (V \ φ a).card with hw
  have hut : u + s = t := by
    rw [hu, hs, ht, ← sum_add_distrib]
    exact sum_congr rfl fun a ha => Nat.sub_add_cancel (card_le_card (hφ.le a ha))
  have hwt : w + t = n * N := by
    rw [hw, ht, ← sum_add_distrib, hN, mul_comm, ← smul_eq_mul, ← sum_const]
    exact sum_congr rfl fun a ha => card_sdiff_add_card_eq_card (hφ.sub a ha)
  have hpos : 0 < N ^ N * 2 ^ (2 * t) :=
    Nat.mul_pos (Nat.pow_pos hA.card_pos) (Nat.pow_pos (by norm_num))
  have key : N ^ N * (N ^ N * 2 ^ (2 * t)) ≤ 2 ^ (2 * s) * (N ^ N * 2 ^ (2 * t)) := by
    calc N ^ N * (N ^ N * 2 ^ (2 * t))
        = (N ^ N * 2 ^ u) ^ 2 * 2 ^ (2 * s) := by
          rw [← hut, show 2 * (u + s) = u * 2 + 2 * s by ring, pow_add, pow_mul]
          ring
      _ ≤ (2 ^ (n * N)) ^ 2 * 2 ^ (2 * s) :=
          Nat.mul_le_mul_right _ (Nat.pow_le_pow_left h4 2)
      _ = 2 ^ (2 * s) * (2 ^ (2 * w) * 2 ^ (2 * t)) := by
          rw [← hwt, ← pow_mul, ← pow_add, ← pow_add, ← pow_add]
          ring_nf
      _ ≤ 2 ^ (2 * s) * (N ^ N * 2 ^ (2 * t)) :=
          Nat.mul_le_mul_left _ (Nat.mul_le_mul_right _ h2)
  exact Nat.le_of_mul_le_mul_right key hpos
