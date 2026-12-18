import Mathlib.Data.ZMod.Basic
import Mathlib.Data.Nat.Factorization.Basic
import Mathlib.Data.Nat.Squarefree
import Mathlib.FieldTheory.Finite.Basic
import Mathlib.GroupTheory.SpecificGroups.Cyclic
import Mathlib.RingTheory.RootsOfUnity.Basic
import Mathlib.Tactic

private lemma all_even_and_half {α : Type*} [DecidableEq α] (S : Finset α)
    (p : ℕ) [Fact p.Prime] (hp2 : p ≠ 2) :
    ∀ j : ℕ, ∀ f : α → ℕ,
      (∀ k < 2 ^ j,
        ((S.powerset.filter fun T => (∑ q ∈ T, f q) % 2 ^ j = k).card : ZMod p) =
          if k = 0 then (2 ^ S.card : ZMod p) else 0) →
      ∀ q ∈ S, 2 ^ j ∣ f q := by
  intro j
  induction j with
  | zero =>
    intro f _ q _
    simp
  | succ j ih =>
    intro f hf
    -- First show 2 ∣ f q for all q ∈ S using (-1)^k weighting
    have hsum_eq : ∑ T ∈ S.powerset, ((-1 : ZMod p) ^ (∑ q ∈ T, f q)) = (2 ^ S.card : ZMod p) := by
      have hfib := Finset.sum_fiberwise_of_maps_to
        (g := fun T : Finset α => (∑ q ∈ T, f q) % 2 ^ (j + 1))
        (s := S.powerset) (t := Finset.range (2 ^ (j + 1)))
        (f := fun T : Finset α => (-1 : ZMod p) ^ (∑ q ∈ T, f q))
        (fun T _ => Finset.mem_range.mpr (Nat.mod_lt _ (by positivity)))
      rw [← hfib]
      have hterm : ∀ k ∈ Finset.range (2 ^ (j + 1)),
          ∑ T ∈ S.powerset.filter (fun T => (∑ q ∈ T, f q) % 2 ^ (j + 1) = k),
            (-1 : ZMod p) ^ (∑ q ∈ T, f q) =
          if k = 0 then (2 ^ S.card : ZMod p) else 0 := by
        intro k hk
        have hk_lt : k < 2 ^ (j + 1) := Finset.mem_range.mp hk
        have hconst : ∀ T ∈ S.powerset.filter (fun T => (∑ q ∈ T, f q) % 2 ^ (j + 1) = k),
            (-1 : ZMod p) ^ (∑ q ∈ T, f q) = (-1 : ZMod p) ^ k := by
          intro T hT
          have hmod : (∑ q ∈ T, f q) % 2 ^ (j + 1) = k := (Finset.mem_filter.mp hT).2
          have hpar : (∑ q ∈ T, f q) % 2 = k % 2 := by
            have hd : 2 ∣ 2 ^ (j + 1) := ⟨2 ^ j, by ring⟩
            rw [← hmod, Nat.mod_mod_of_dvd _ hd]
          rw [neg_one_pow_eq_pow_mod_two, neg_one_pow_eq_pow_mod_two (n := k), hpar]
        rw [Finset.sum_congr rfl hconst, Finset.sum_const, nsmul_eq_mul, hf k hk_lt]
        split_ifs with h0
        · simp [h0]
        · simp
      rw [Finset.sum_congr rfl hterm, Finset.sum_ite_eq']
      simp [show 0 < 2 ^ (j + 1) by positivity]
    have hprod : ∑ T ∈ S.powerset, ((-1 : ZMod p) ^ (∑ q ∈ T, f q)) =
        ∏ q ∈ S, (1 + (-1 : ZMod p) ^ f q) := by
      rw [show (∏ q ∈ S, (1 + (-1 : ZMod p) ^ f q)) = ∏ q ∈ S, ((-1 : ZMod p) ^ f q + 1) from
        Finset.prod_congr rfl fun _ _ => add_comm _ _, Finset.prod_add]
      refine Finset.sum_congr rfl fun T _ => ?_
      rw [Finset.prod_const_one, mul_one]
      exact (Finset.prod_pow_eq_pow_sum T f (-1 : ZMod p)).symm
    have heven : ∀ q ∈ S, 2 ∣ f q := by
      intro q hq
      by_contra hodd
      have hmod1 : f q % 2 = 1 := by omega
      have hzero : (1 + (-1 : ZMod p) ^ f q) = 0 := by
        rw [neg_one_pow_eq_pow_mod_two, hmod1, pow_one]; ring
      have hprod0 : ∏ a ∈ S, (1 + (-1 : ZMod p) ^ f a) = 0 :=
        Finset.prod_eq_zero hq hzero
      rw [hprod, hprod0] at hsum_eq
      have h2ne : (2 : ZMod p) ≠ 0 := by
        intro h
        have hd : p ∣ 2 := (ZMod.natCast_eq_zero_iff 2 p).mp (by simpa using h)
        have hle := Nat.le_of_dvd (by norm_num) hd
        have hp_gt := (Fact.out : p.Prime).two_le
        omega
      exact pow_ne_zero S.card h2ne hsum_eq.symm
    -- Halve f and apply IH
    set f' : α → ℕ := fun q => f q / 2
    have hhalf_hyp : ∀ k < 2 ^ j,
        ((S.powerset.filter fun T => (∑ q ∈ T, f' q) % 2 ^ j = k).card : ZMod p) =
          if k = 0 then (2 ^ S.card : ZMod p) else 0 := by
      intro k hk
      have hfilt : S.powerset.filter (fun T => (∑ q ∈ T, f' q) % 2 ^ j = k) =
          S.powerset.filter (fun T => (∑ q ∈ T, f q) % 2 ^ (j + 1) = 2 * k) := by
        ext T
        simp only [Finset.mem_filter, Finset.mem_powerset]
        refine and_congr_right fun hTS => ?_
        have hsum2 : ∑ q ∈ T, f q = 2 * ∑ q ∈ T, f' q := by
          rw [Finset.mul_sum]
          refine Finset.sum_congr rfl fun q hq => ?_
          have := heven q (hTS hq)
          dsimp [f']; omega
        rw [hsum2, show 2 ^ (j + 1) = 2 * 2 ^ j by ring, Nat.mul_mod_mul_left]
        omega
      rw [hfilt, hf (2 * k) (by ring_nf; omega)]
      simp
    have hIH := ih f' hhalf_hyp
    intro q hq
    have h1 := hIH q hq
    have h2 := heven q hq
    obtain ⟨c, hc⟩ := h1
    refine ⟨c, ?_⟩
    have : f q = 2 * f' q := by dsimp [f']; omega
    rw [this, hc]; ring

theorem problem5 (n p r m : ℕ) (hn : 0 < n) (hs : Squarefree n)
    (hr : r.Prime) (hf : r = 2 ^ (2 ^ m) + 1)
    (hp : p.Prime) (hpn : p ∣ n) (hpr : Nat.ModEq r p 1)
    (ha : ∀ x : ℤ, (n : ℤ) ∣ (∑ d ∈ n.divisors, x ^ d) - (n.divisors.card : ℤ) * x) :
    ∀ d ∈ n.divisors, Nat.ModEq r d 1 := by
  have : Fact p.Prime := ⟨hp⟩
  have : Fact r.Prime := ⟨hr⟩
  have hr_ge3 : 3 ≤ r := by
    have : 1 ≤ 2 ^ m := Nat.one_le_pow _ _ (by norm_num)
    have : 2 ≤ 2 ^ (2 ^ m) := by
      calc 2 = 2 ^ 1 := (pow_one 2).symm
        _ ≤ 2 ^ (2 ^ m) := Nat.pow_le_pow_right (by norm_num) this
    omega
  have hr_dvd_pm1 : r ∣ p - 1 := by
    have h1 : 1 ≤ p := hp.one_le
    have hpr' : p % r = 1 := by
      rw [Nat.ModEq, Nat.mod_eq_of_lt (by omega : 1 < r)] at hpr; exact hpr
    exact Nat.dvd_iff_mod_eq_zero.mpr (by
      have hp_eq : p = (p - 1) + 1 := by omega
      have hdiv : p - 1 = r * (p / r) := by
        have := Nat.div_add_mod p r; omega
      rw [hdiv, Nat.mul_mod_right])
  have hp_gt_r : r < p := by
    have hpos : 0 < p - 1 := by have := hp.two_le; omega
    have := Nat.le_of_dvd hpos hr_dvd_pm1
    omega
  have hp2 : p ≠ 2 := by omega
  have hr_ne_0_mod_p : (r : ZMod p) ≠ 0 := by
    intro h
    have := Nat.le_of_dvd (by omega) ((ZMod.natCast_eq_zero_iff r p).mp h)
    omega
  -- Find an element ζ ∈ ZMod p of exact order r
  have : IsCyclic (ZMod p)ˣ := inferInstance
  obtain ⟨g, hg⟩ := IsCyclic.exists_generator (α := (ZMod p)ˣ)
  have hord_g : orderOf g = p - 1 := by
    rw [orderOf_eq_card_of_forall_mem_zpowers hg, Nat.card_eq_fintype_card, ZMod.card_units]
  set q0 := (p - 1) / r
  set ζu : (ZMod p)ˣ := g ^ q0
  have hord_ζu : orderOf ζu = r := by
    rw [orderOf_pow, hord_g]
    have hmul : q0 * r = p - 1 := Nat.div_mul_cancel hr_dvd_pm1
    rw [← hmul, Nat.gcd_eq_right (dvd_mul_right q0 r)]
    have hq0_pos : 0 < q0 := by
      have hpos : 0 < p - 1 := by have := hp.two_le; omega
      exact Nat.div_pos (Nat.le_of_dvd hpos hr_dvd_pm1) (by omega)
    exact Nat.mul_div_cancel_left r hq0_pos
  set ζ : ZMod p := (ζu : ZMod p)
  have hζ_pow_r : ζ ^ r = 1 := by
    change ((ζu ^ r : (ZMod p)ˣ) : ZMod p) = 1
    rw [← hord_ζu, pow_orderOf_eq_one, Units.val_one]
  have hζ_pow_eq_one_iff : ∀ a : ℕ, ζ ^ a = 1 ↔ r ∣ a := by
    intro a
    constructor
    · intro h
      have hu : ζu ^ a = 1 := Units.ext (by simpa [ζ] using h)
      rw [← hord_ζu]
      exact orderOf_dvd_of_pow_eq_one hu
    · rintro ⟨c, rfl⟩
      rw [pow_mul, hζ_pow_r, one_pow]
  have hgeom : ∀ a : ℕ, ∑ j ∈ Finset.range r, ζ ^ (a * j) = if r ∣ a then (r : ZMod p) else 0 := by
    intro a
    by_cases h : r ∣ a
    · simp only [h, ↓reduceIte]
      have : ∀ j ∈ Finset.range r, ζ ^ (a * j) = 1 := fun j _ =>
        (hζ_pow_eq_one_iff _).mpr (dvd_mul_of_dvd_left h j)
      rw [Finset.sum_congr rfl this, Finset.sum_const, Finset.card_range, nsmul_eq_mul, mul_one]
    · simp only [h, ↓reduceIte]
      have hne : ζ ^ a ≠ 1 := fun h1 => h ((hζ_pow_eq_one_iff a).mp h1)
      have hsum : (ζ ^ a - 1) * ∑ j ∈ Finset.range r, (ζ ^ a) ^ j = (ζ ^ a) ^ r - 1 := by
        rw [mul_comm, geom_sum_mul]
      have hrhs : (ζ ^ a) ^ r - 1 = 0 := by
        rw [← pow_mul, mul_comm, pow_mul, hζ_pow_r, one_pow, sub_self]
      rw [hrhs] at hsum
      have h0 : ∑ j ∈ Finset.range r, (ζ ^ a) ^ j = 0 :=
        (mul_eq_zero.mp hsum).resolve_left (sub_ne_zero.mpr hne)
      convert h0 using 2 with j _
      rw [← pow_mul]
  -- Residue class counts mod r modulo p
  have hcnt : ∀ b < r,
      ((n.divisors.filter fun d => d % r = b).card : ZMod p) =
        if b = 1 then (n.divisors.card : ZMod p) else 0 := by
    intro b hb
    have hha_mod_p : ∀ j : ℕ,
        ∑ d ∈ n.divisors, ζ ^ (d * j) = (n.divisors.card : ZMod p) * ζ ^ j := by
      intro j
      set x : ℤ := ((ζ ^ j).val : ℤ)
      have hdvd : (p : ℤ) ∣ (∑ d ∈ n.divisors, x ^ d) - (n.divisors.card : ℤ) * x :=
        dvd_trans (Int.natCast_dvd_natCast.mpr hpn) (ha x)
      have hz : (((∑ d ∈ n.divisors, x ^ d) - (n.divisors.card : ℤ) * x : ℤ) : ZMod p) = 0 :=
        (ZMod.intCast_zmod_eq_zero_iff_dvd _ p).mpr hdvd
      push_cast at hz
      have hxc : (x : ZMod p) = ζ ^ j := by simp [x]
      rw [hxc] at hz
      have h1 : ∑ d ∈ n.divisors, (ζ ^ j) ^ d = (n.divisors.card : ZMod p) * ζ ^ j :=
        sub_eq_zero.mp hz
      convert h1 using 2 with d _
      rw [← pow_mul, mul_comm]
    have hsum_j : ∑ j ∈ Finset.range r, (∑ d ∈ n.divisors, ζ ^ (d * j)) * ζ ^ ((r - b) * j) =
        ∑ j ∈ Finset.range r, ((n.divisors.card : ZMod p) * ζ ^ j) * ζ ^ ((r - b) * j) :=
      Finset.sum_congr rfl fun j _ => by rw [hha_mod_p j]
    have hlhs : ∑ j ∈ Finset.range r, (∑ d ∈ n.divisors, ζ ^ (d * j)) * ζ ^ ((r - b) * j) =
        (r : ZMod p) * ((n.divisors.filter fun d => d % r = b).card : ZMod p) := by
      calc ∑ j ∈ Finset.range r, (∑ d ∈ n.divisors, ζ ^ (d * j)) * ζ ^ ((r - b) * j)
          = ∑ j ∈ Finset.range r, ∑ d ∈ n.divisors, ζ ^ ((d + (r - b)) * j) := by
              refine Finset.sum_congr rfl fun j _ => ?_
              rw [Finset.sum_mul]
              refine Finset.sum_congr rfl fun d _ => ?_
              rw [← pow_add]; congr 1; ring
        _ = ∑ d ∈ n.divisors, ∑ j ∈ Finset.range r, ζ ^ ((d + (r - b)) * j) := Finset.sum_comm
        _ = ∑ d ∈ n.divisors, (if r ∣ d + (r - b) then (r : ZMod p) else 0) :=
              Finset.sum_congr rfl fun d _ => hgeom (d + (r - b))
        _ = ∑ d ∈ n.divisors, (if d % r = b then (r : ZMod p) else 0) := by
              refine Finset.sum_congr rfl fun d _ => ?_
              have hiff : r ∣ d + (r - b) ↔ d % r = b := by
                rw [Nat.dvd_iff_mod_eq_zero, Nat.add_mod]
                have hdr : d % r < r := Nat.mod_lt d (by omega)
                by_cases h0 : b = 0
                · subst h0; simp
                · have hrb : (r - b) % r = r - b := Nat.mod_eq_of_lt (by omega)
                  rw [hrb]
                  constructor
                  · intro h
                    have hlt : d % r + (r - b) < 2 * r := by omega
                    have heq : d % r + (r - b) = r := by
                      obtain ⟨c, hc⟩ := Nat.dvd_of_mod_eq_zero h
                      have : c = 1 := by
                        have hpos : 0 < d % r + (r - b) := by omega
                        nlinarith
                      rw [this, mul_one] at hc; exact hc
                    omega
                  · intro h; rw [h, Nat.add_sub_of_le (by omega), Nat.mod_self]
              simp [hiff]
        _ = (n.divisors.filter fun d => d % r = b).card • (r : ZMod p) := by
              rw [Finset.sum_ite, Finset.sum_const_zero, add_zero, Finset.sum_const]
        _ = (r : ZMod p) * ((n.divisors.filter fun d => d % r = b).card : ZMod p) := by
              rw [nsmul_eq_mul, mul_comm]
    have hrhs : ∑ j ∈ Finset.range r, ((n.divisors.card : ZMod p) * ζ ^ j) * ζ ^ ((r - b) * j) =
        (r : ZMod p) * (if b = 1 then (n.divisors.card : ZMod p) else 0) := by
      calc ∑ j ∈ Finset.range r, ((n.divisors.card : ZMod p) * ζ ^ j) * ζ ^ ((r - b) * j)
          = (n.divisors.card : ZMod p) * ∑ j ∈ Finset.range r, ζ ^ ((1 + (r - b)) * j) := by
              rw [Finset.mul_sum]
              refine Finset.sum_congr rfl fun j _ => ?_
              rw [mul_assoc, ← pow_add]; congr 2; ring
        _ = (n.divisors.card : ZMod p) * (if r ∣ 1 + (r - b) then (r : ZMod p) else 0) := by
              rw [hgeom (1 + (r - b))]
        _ = (r : ZMod p) * (if b = 1 then (n.divisors.card : ZMod p) else 0) := by
              have hiff : r ∣ 1 + (r - b) ↔ b = 1 := by
                rw [Nat.dvd_iff_mod_eq_zero]
                constructor
                · intro h
                  have hlt : 1 + (r - b) < 2 * r := by omega
                  by_cases h0 : b = 0
                  · subst h0; simp [Nat.mod_eq_of_lt (by omega : 1 < r)] at h
                  · have : 1 + (r - b) = r := by
                      have hd := Nat.dvd_of_mod_eq_zero h
                      obtain ⟨c, hc⟩ := hd
                      have : c = 1 := by
                        have hpos : 0 < 1 + (r - b) := by omega
                        nlinarith
                      rw [this, mul_one] at hc; exact hc
                    omega
                · rintro rfl; rw [Nat.add_sub_of_le (by omega), Nat.mod_self]
              simp only [hiff]; split_ifs <;> ring
    rw [hlhs, hrhs] at hsum_j
    exact mul_left_cancel₀ hr_ne_0_mod_p hsum_j
  -- Bijection between n.divisors and S.powerset (S = n.primeFactors)
  set S : Finset ℕ := n.primeFactors
  have hprod_bij : ∀ T ∈ S.powerset, ∏ q ∈ T, q ∈ n.divisors := by
    intro T hT
    have hTS : T ⊆ S := Finset.mem_powerset.mp hT
    rw [Nat.mem_divisors]
    refine ⟨?_, hn.ne_zero⟩
    calc ∏ q ∈ T, q ∣ ∏ q ∈ S, q := Finset.prod_dvd_prod_of_subset _ _ _ hTS
      _ ∣ n := Nat.prod_primeFactors_dvd n
  have hbij_div : ∀ d ∈ n.divisors, ∃! T, T ∈ S.powerset ∧ ∏ q ∈ T, q = d := by
    intro d hd
    have hdn : d ∣ n := (Nat.mem_divisors.mp hd).1
    have hds : Squarefree d := hs.squarefree_of_dvd hdn
    have hd0 : d ≠ 0 := ne_zero_of_dvd_ne_zero hn.ne_zero hdn
    refine ⟨d.primeFactors, ⟨?_, ?_⟩, ?_⟩
    · exact Finset.mem_powerset.mpr (Nat.primeFactors_mono hdn hn.ne_zero)
    · exact Nat.prod_primeFactors_of_squarefree hds
    · rintro T ⟨hTS, hTeq⟩
      have hprimes : ∀ q ∈ T, q.Prime := fun q hq =>
        Nat.prime_of_mem_primeFactors (Finset.mem_powerset.mp hTS hq)
      rw [← hTeq]
      ext q
      simp only [Nat.mem_primeFactors, ne_eq]
      constructor
      · intro hq
        refine ⟨hprimes q hq, Finset.dvd_prod_of_mem _ hq, ?_⟩
        exact Finset.prod_ne_zero_iff.mpr fun a ha => (hprimes a ha).ne_zero
      · rintro ⟨hqp, hqd, _⟩
        obtain ⟨a, haT, hqa⟩ := (hqp.prime.dvd_finsetProd_iff id).mp hqd
        have heq : q = a := (Nat.prime_dvd_prime_iff_eq hqp (hprimes a haT)).mp hqa
        exact heq ▸ haT
  have hcard_bij : ∀ P : ℕ → Prop, [DecidablePred P] →
      (n.divisors.filter P).card = (S.powerset.filter fun T => P (∏ q ∈ T, q)).card := by
    intro P _
    refine Finset.card_bij (fun d _ => d.primeFactors) ?_ ?_ ?_
    · intro d hd
      have hdn : d ∣ n := (Nat.mem_divisors.mp (Finset.mem_filter.mp hd).1).1
      have hP : P d := (Finset.mem_filter.mp hd).2
      have hprod_d : ∏ q ∈ d.primeFactors, q = d := Nat.prod_primeFactors_of_squarefree (hs.squarefree_of_dvd hdn)
      exact Finset.mem_filter.mpr ⟨Finset.mem_powerset.mpr (Nat.primeFactors_mono hdn hn.ne_zero), hprod_d.symm ▸ hP⟩
    · intro d1 hd1 d2 hd2 heq
      have h1 : ∏ q ∈ d1.primeFactors, q = d1 := Nat.prod_primeFactors_of_squarefree (hs.squarefree_of_dvd (Nat.mem_divisors.mp (Finset.mem_filter.mp hd1).1).1)
      have h2 : ∏ q ∈ d2.primeFactors, q = d2 := Nat.prod_primeFactors_of_squarefree (hs.squarefree_of_dvd (Nat.mem_divisors.mp (Finset.mem_filter.mp hd2).1).1)
      rw [← h1, heq, h2]
    · intro T hT
      have hTS : T ∈ S.powerset := (Finset.mem_filter.mp hT).1
      have hP : P (∏ q ∈ T, q) := (Finset.mem_filter.mp hT).2
      have hmem : ∏ q ∈ T, q ∈ n.divisors := hprod_bij T hTS
      refine ⟨∏ q ∈ T, q, Finset.mem_filter.mpr ⟨hmem, hP⟩, ?_⟩
      obtain ⟨T0, _, huniq⟩ := hbij_div (∏ q ∈ T, q) hmem
      have h1 : T0 = T := (huniq T ⟨hTS, rfl⟩).symm
      have h2 : T0 = (∏ q ∈ T, q).primeFactors :=
        (huniq _ ⟨Finset.mem_powerset.mpr (Nat.primeFactors_mono (Nat.mem_divisors.mp hmem).1 hn.ne_zero),
          Nat.prod_primeFactors_of_squarefree (hs.squarefree_of_dvd (Nat.mem_divisors.mp hmem).1)⟩).symm
      rw [← h2, h1]
  have hdiv_card : n.divisors.card = 2 ^ S.card := by
    have := hcard_bij (fun _ => True)
    simpa [Finset.card_powerset] using this
  -- Show r ∉ S
  have hr_not_mem : r ∉ S := by
    intro hrS
    have hc0 := hcnt 0 (by omega)
    simp only [↓reduceIte, zero_ne_one] at hc0
    rw [hcard_bij (fun d => d % r = 0)] at hc0
    have hfilt_eq : S.powerset.filter (fun T => (∏ q ∈ T, q) % r = 0) =
        (S.erase r).powerset.image (fun T => insert r T) := by
      ext T
      simp only [Finset.mem_filter, Finset.mem_powerset, Finset.mem_image]
      constructor
      · rintro ⟨hTS, hmod⟩
        have hrT : r ∈ T := by
          have hdvd : r ∣ ∏ q ∈ T, q := Nat.dvd_of_mod_eq_zero hmod
          obtain ⟨a, haT, hra⟩ := (hr.prime.dvd_finsetProd_iff id).mp hdvd
          have hap : a.Prime := Nat.prime_of_mem_primeFactors (hTS haT)
          have := (Nat.prime_dvd_prime_iff_eq hr hap).mp hra
          exact this ▸ haT
        refine ⟨T.erase r, ?_, Finset.insert_erase hrT⟩
        exact Finset.erase_subset_erase r hTS
      · rintro ⟨U, hU, rfl⟩
        refine ⟨Finset.insert_subset hrS (hU.trans (Finset.erase_subset r S)), ?_⟩
        rw [Nat.mod_eq_zero_of_dvd]
        exact Finset.dvd_prod_of_mem _ (Finset.mem_insert_self r U)
    have hcard_c0 : (S.powerset.filter fun T => (∏ q ∈ T, q) % r = 0).card = 2 ^ (S.card - 1) := by
      rw [hfilt_eq, Finset.card_image_of_injOn]
      · rw [Finset.card_powerset, Finset.card_erase_of_mem hrS]
      · intro U hU V hV heq
        have hrU : r ∉ U := fun h => (Finset.mem_erase.mp (Finset.mem_powerset.mp hU h)).1 rfl
        have hrV : r ∉ V := fun h => (Finset.mem_erase.mp (Finset.mem_powerset.mp hV h)).1 rfl
        have := congr_arg (fun W => W.erase r) heq
        simpa [hrU, hrV] using this
    rw [hcard_c0] at hc0
    have h2ne : (2 : ZMod p) ≠ 0 := by
      intro h
      have := Nat.le_of_dvd (by norm_num) ((ZMod.natCast_eq_zero_iff 2 p).mp (by simpa using h))
      omega
    exact pow_ne_zero (S.card - 1) h2ne (by simpa using hc0)
  -- Generator h of (ZMod r)ˣ of order r - 1 = 2^(2^m)
  have : IsCyclic (ZMod r)ˣ := inferInstance
  obtain ⟨h, hh⟩ := IsCyclic.exists_generator (α := (ZMod r)ˣ)
  have hord_h : orderOf h = 2 ^ (2 ^ m) := by
    rw [orderOf_eq_card_of_forall_mem_zpowers hh, Nat.card_eq_fintype_card, ZMod.card_units]
    omega
  -- Map each q ∈ S to an exponent e q with h^(e q) = (q : ZMod r)
  have hex_exp : ∀ q : ℕ, q ∈ S → ∃ e : ℕ, ((h ^ e : (ZMod r)ˣ) : ZMod r) = (q : ZMod r) := by
    intro q hq
    have hq_ne : (q : ZMod r) ≠ 0 := by
      intro h0
      have hd : r ∣ q := (ZMod.natCast_eq_zero_iff q r).mp h0
      have hqp : q.Prime := Nat.prime_of_mem_primeFactors hq
      have := (Nat.prime_dvd_prime_iff_eq hr hqp).mp hd
      exact hr_not_mem (this ▸ hq)
    set qu : (ZMod r)ˣ := Units.mk0 (q : ZMod r) hq_ne
    have hmem : qu ∈ Subgroup.zpowers h := hh qu
    rw [Subgroup.mem_zpowers_iff] at hmem
    obtain ⟨z, hz⟩ := hmem
    refine ⟨(z % (orderOf h : ℤ)).toNat, ?_⟩
    have hpos : (0 : ℤ) ≤ z % (orderOf h : ℤ) := Int.emod_nonneg z (by rw [hord_h]; positivity)
    have hpow : h ^ (z % (orderOf h : ℤ)).toNat = h ^ z := by
      rw [← zpow_natCast, Int.toNat_of_nonneg hpos, zpow_mod_orderOf]
    rw [hpow, hz]
    rfl
  classical
  let e : ℕ → ℕ := fun q => if hq : q ∈ S then (hex_exp q hq).choose else 0
  have he_spec : ∀ q ∈ S, ((h ^ e q : (ZMod r)ˣ) : ZMod r) = (q : ZMod r) := by
    intro q hq; dsimp [e]; rw [dite_eq_left hq]; exact (hex_exp q hq).choose_spec
  -- Apply all_even_and_half with j = 2^m
  have hpow_hyp : ∀ k < 2 ^ (2 ^ m),
      ((S.powerset.filter fun T => (∑ q ∈ T, e q) % 2 ^ (2 ^ m) = k).card : ZMod p) =
        if k = 0 then (2 ^ S.card : ZMod p) else 0 := by
    intro k hk
    set b : ℕ := ((h ^ k : (ZMod r)ˣ) : ZMod r).val
    have hb_lt : b < r := ZMod.val_lt _
    have hcb := hcnt b hb_lt
    rw [hcard_bij (fun d => d % r = b), hdiv_card] at hcb
    have hb_eq_1 : b = 1 ↔ k = 0 := by
      constructor
      · intro h1
        have hu : h ^ k = 1 := by
          apply Units.ext
          rw [Units.val_one]
          have : ((h ^ k : (ZMod r)ˣ) : ZMod r) = (b : ZMod r) := (ZMod.natCast_zmod_val _).symm
          rw [this, h1]; simp
        have hdvd := orderOf_dvd_of_pow_eq_one hu
        rw [hord_h] at hdvd
        by_contra hk0
        have := Nat.le_of_dvd (Nat.pos_of_ne_zero hk0) hdvd
        omega
      · rintro rfl
        simp [b, ZMod.val_one'' (by omega : r ≠ 1)]
    have hfilt_eq : (S.powerset.filter fun T => (∑ q ∈ T, e q) % 2 ^ (2 ^ m) = k) =
        (S.powerset.filter fun T => (∏ q ∈ T, q) % r = b) := by
      ext T
      simp only [Finset.mem_filter, Finset.mem_powerset]
      refine and_congr_right fun hTS => ?_
      have hprod_eq : ((∏ q ∈ T, q : ℕ) : ZMod r) = ((h ^ (∑ q ∈ T, e q) : (ZMod r)ˣ) : ZMod r) := by
        rw [Nat.cast_prod, ← Finset.prod_pow_eq_pow_sum]
        have hvp : ((∏ q ∈ T, h ^ e q : (ZMod r)ˣ) : ZMod r) = ∏ q ∈ T, ((h ^ e q : (ZMod r)ˣ) : ZMod r) :=
          map_prod (Units.coeHom (ZMod r)) _ _
        rw [hvp]
        exact Finset.prod_congr rfl fun q hq => (he_spec q (hTS hq)).symm
      constructor
      · intro hmod
        have hpow_eq : h ^ (∑ q ∈ T, e q) = h ^ k := by
          rw [← hmod, ← hord_h, pow_mod_orderOf]
        have hz : ((∏ q ∈ T, q : ℕ) : ZMod r) = ((h ^ k : (ZMod r)ˣ) : ZMod r) := by
          rw [hprod_eq, hpow_eq]
        have hval := congr_arg ZMod.val hz
        rw [ZMod.val_natCast] at hval
        exact hval
      · intro hmod
        have hz : ((∏ q ∈ T, q : ℕ) : ZMod r) = ((h ^ k : (ZMod r)ˣ) : ZMod r) := by
          calc ((∏ q ∈ T, q : ℕ) : ZMod r)
              = (((∏ q ∈ T, q) % r : ℕ) : ZMod r) := (ZMod.natCast_mod _ _).symm
            _ = (b : ZMod r) := by rw [hmod]
            _ = ((h ^ k : (ZMod r)ˣ) : ZMod r) := ZMod.natCast_zmod_val _
        rw [hprod_eq] at hz
        have hu : h ^ (∑ q ∈ T, e q) = h ^ k := Units.ext hz
        have hmod1 : h ^ ((∑ q ∈ T, e q) % 2 ^ (2 ^ m)) = h ^ k := by
          rw [← hord_h, pow_mod_orderOf]; exact hu
        have hlt1 : (∑ q ∈ T, e q) % 2 ^ (2 ^ m) < orderOf h := by
          rw [hord_h]; exact Nat.mod_lt _ (by positivity)
        have hlt2 : k < orderOf h := by rw [hord_h]; exact hk
        exact (pow_eq_pow_iff_modEq.mp hmod1).eq_of_lt_of_lt hlt1 hlt2
    rw [hfilt_eq, hcb]
    simp only [hb_eq_1]
    push_cast
    rfl
  have hdvd_e : ∀ q ∈ S, 2 ^ (2 ^ m) ∣ e q :=
    all_even_and_half S p hp2 (2 ^ m) e hpow_hyp
  -- Every q ∈ S satisfies q ≡ 1 [MOD r]
  have hq_mod : ∀ q ∈ S, Nat.ModEq r q 1 := by
    intro q hq
    obtain ⟨c, hc⟩ := hdvd_e q hq
    have hz : (q : ZMod r) = 1 := by
      rw [← he_spec q hq, hc, ← hord_h, pow_mul, pow_orderOf_eq_one, one_pow, Units.val_one]
    rw [Nat.ModEq]
    have hval := congr_arg ZMod.val hz
    rw [ZMod.val_natCast, ZMod.val_one'' (by omega : r ≠ 1)] at hval
    rw [hval, Nat.mod_eq_of_lt (by omega : 1 < r)]
  -- Every divisor d ∈ n.divisors is a product of primes in S, hence d ≡ 1 [MOD r]
  intro d hd
  have hdn : d ∣ n := (Nat.mem_divisors.mp hd).1
  have hds : Squarefree d := hs.squarefree_of_dvd hdn
  rw [← Nat.prod_primeFactors_of_squarefree hds]
  have hsub : d.primeFactors ⊆ S := Nat.primeFactors_mono hdn hn.ne_zero
  have hz : ((∏ q ∈ d.primeFactors, q : ℕ) : ZMod r) = 1 := by
    rw [Nat.cast_prod]
    refine Finset.prod_eq_one fun q hq => ?_
    have hmod := hq_mod q (hsub hq)
    rw [Nat.ModEq] at hmod
    rw [← ZMod.natCast_mod, hmod, Nat.mod_eq_of_lt (by omega : 1 < r), Nat.cast_one]
  rw [Nat.ModEq]
  have hval := congr_arg ZMod.val hz
  rw [ZMod.val_natCast, ZMod.val_one'' (by omega : r ≠ 1)] at hval
  rw [hval, Nat.mod_eq_of_lt (by omega : 1 < r)]
